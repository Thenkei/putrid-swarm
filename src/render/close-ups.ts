// Gérard, the Chief, and what stands behind the garage's shutter: three pages that show them large, each on one flat
// painting. They live while they are looked at, out of pieces cut from that same painting (tools/close-ups.py) and drawn
// over it in its own pixels. Each picture ends on the painting: what a page shows next starts from there.

import { blink, breath, lidsDown, sway, swung } from './alive';
import LAYOUT from './close-ups.json';
import { DEGREE, hinged, place, type Piece, type Pieces, type Pivot, type Sheet } from './cutout';
import { hash2, smoothstep } from './noise';
import { MOUTHS, nearestMouth } from './talking';

const GERARD = LAYOUT.mechanic as unknown as Pieces;
const BILL = LAYOUT['mechanic-bill'] as unknown as Pieces;
const CHIEF = LAYOUT.chief as unknown as Pieces;
const SHUTTER = LAYOUT.shutter as unknown as Pieces;

/** One of several pictures of the same thing, from barely to fully: none of them at 0. */
const step = (amount: number, steps: number): number => Math.round(Math.min(1, amount) * steps) - 1;

/** Something that comes at `from`, holds, and has gone by `to`, both taking `ease` seconds. */
const held = (t: number, from: number, to: number, ease: number): number =>
  smoothstep(from, from + ease, t) * (1 - smoothstep(to - ease, to, t));

/** What is drawn by `draw` drawn out from a point, as what comes nearer is. */
function grown(ctx: CanvasRenderingContext2D, [x, y]: Pivot, across: number, along: number, draw: () => void): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(across, along);
  ctx.translate(-x, -y);
  draw();
  ctx.restore();
}

/** What is behind the pieces of each picture that fills its page. */
const BEHIND = {
  palm: [GERARD.room],
  bill: [BILL['behind.head'], BILL['behind.arm']],
  welcome: [CHIEF['behind.chain'], CHIEF['behind.whistle'], CHIEF['behind.head']],
  door: [CHIEF['behind.pointing']],
} satisfies Record<string, readonly (Piece | undefined)[]>;
export type Picture = keyof typeof BEHIND;

/** Takes off the painting of a picture what moves in it. */
export function empty(ctx: CanvasRenderingContext2D, art: Sheet, picture: Picture): void {
  for (const piece of BEHIND[picture]) place(ctx, art, piece);
}

/**
 * A picture that is painted once and kept, as large as the canvas of its page. Every frame starts from there: to take the
 * painting from its file each time, and empty it, would cost more than all that moves.
 */
export function kept(page: HTMLCanvasElement, paint: (ctx: CanvasRenderingContext2D) => void): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = page.width;
  canvas.height = page.height;
  const ctx = canvas.getContext('2d');
  if (ctx) paint(ctx);
  return canvas;
}

/** Thirty pictures a second are enough for a breath or a finger, and half the work: says at which frames one is due. */
export class Beat {
  private rested = Infinity;

  due(dt: number): boolean {
    this.rested += dt;
    if (this.rested < .03) return false;
    this.rested = 0;
    return true;
  }
}

// --- Gérard: "Bougez pas."

/** He leans on his bench: what is below his chest does not move. */
const CHEST: Pivot = [0, 250];
/** The nape of his neck, the heel of his hand, and what the hook hangs from. */
const NAPE: Pivot = [400, 205];
const HEEL: Pivot = [190, 348];
const PULLEY: Pivot = [46, 132];
/** The chain's two loops hang from here down. */
const LOOPS_FROM = 150;
/** When his palm has come. */
const THERE = 1.1;

/** 1 before his palm has come, 0 once it is there: it goes a little too far first. */
const palmAway = (t: number): number => (t >= THERE ? 0 : 1 - 1.1 * smoothstep(.28, .68, t) + .1 * smoothstep(.68, THERE, t));

/**
 * He holds his palm up until the chain rasps, `until` seconds in: by then he is back on the painting. When the pieces came
 * `late`, after the picture was seen, a palm that is already there does not come again, and the rest starts gently.
 */
export function drawPalm(ctx: CanvasRenderingContext2D, art: Sheet, t: number, until: number, late = 0): void {
  const left = Math.max(0, until - t);
  const begun = late > 0 ? smoothstep(late, late + .5, t) : 1;
  const settled = begun * smoothstep(0, .4, left);
  const away = late > 0 ? 0 : palmAway(t);
  // He has the time of a long line to make himself understood; on a later visit he only looks up at his hoist.
  const long = until > 3.4;
  const look = held(-left, -.8, -.1, .1), leans = begun * held(-left, -.84, -.02, .28);
  const brow = long ? begun * held(t, 1.75, 3, .2) : 0;
  const lids = Math.max(lidsDown(.16 - left), long ? Math.max(lidsDown(t - 1.45), lidsDown(1.45 - left)) : 0);
  const air = begun * breath(-left, 3.5);
  // His shoulders rise as he breathes, and have risen to put out his arm.
  const rises = .032 * air - .07 * away;

  ctx.save();
  ctx.transform(1, 0, .016 * sway(t, .31, 2) * settled, 1, -.016 * sway(t, .31, 2) * settled * LOOPS_FROM, 0);
  place(ctx, art, GERARD.loops);
  ctx.restore();
  // Knocked as he put his arm up, it swings until it is still.
  hinged(ctx, art, GERARD.hook, PULLEY, (1.9 * swung(t + .2, .47, .42) + .35 * sway(t, .36, 5)) * settled * DEGREE);

  grown(ctx, CHEST, 1, 1 + rises, () => place(ctx, art, GERARD.body));
  ctx.save();
  ctx.translate(NAPE[0] - 1.6 * leans, NAPE[1] - (CHEST[1] - NAPE[1]) * rises - .5 * air);
  ctx.rotate((-1.1 * away - 1.1 * leans + .5 * brow + .22 * sway(t, .21, 7) * settled) * DEGREE);
  ctx.translate(-NAPE[0], -NAPE[1]);
  place(ctx, art, GERARD.head);
  place(ctx, art, GERARD[`brow.${step(brow, 4)}`]);
  for (const eye of ['near', 'far']) {
    place(ctx, art, GERARD[`${eye}.look.${step(look, 2)}`]);
    place(ctx, art, GERARD[`${eye}.lid.${step(lids, 3)}`]);
  }
  ctx.restore();
  // Nobody holds an arm out quite still.
  const near = 1 - .1 * away, across = .0045 * sway(t, .27, 3), along = .0055 * sway(t, .23, 1);
  grown(ctx, HEEL, near + across * settled, near + along * settled, () => hinged(ctx, art, GERARD.hand, HEEL, -2.6 * away * DEGREE));
}

// --- Gérard: the bill

/** The mouths his line asks for. */
const BILL_MOUTHS = Object.fromEntries([...'agdqhij'].map(letter => [letter, MOUTHS[letter]!]));
/** Where his neck comes out of his collar, and the heel of the hand that writes. */
const COLLAR: Pivot = [168, 112];
const WRIST: Pivot = [112, 376];
/** He writes once his line is said, looks up, writes on; then whenever he thinks of something. */
const LOOKS_UP = 3.7, LOOKS_DOWN = 5.1;
const WRITES: readonly (readonly [from: number, to: number])[] = [[1.5, 3.4], [5.35, 7.3]];
const THINKS_FROM = 8, THINKS_FOR = 6.5;

/** The last thing he began to write, and when he stops. */
function writing(t: number): readonly [from: number, to: number] {
  if (t < THINKS_FROM) return WRITES[t < WRITES[1]![0] ? 0 : 1]!;
  const nth = Math.floor((t - THINKS_FROM) / THINKS_FOR);
  const from = THINKS_FROM + (nth + .1 + .25 * hash2(nth, 3, 17)) * THINKS_FOR;
  return [from, from + 1.2 + 1.9 * hash2(nth, 5, 17)];
}

/**
 * He tells you that it goes on the bill, and his pencil goes on. `t` counts from when the bill is before him; `mouth` is
 * a shape of `MOUTHS`, and `lean` how much he leans on the syllable he is at. `comes` while his hand is still painted
 * coming: only his head is here then.
 */
export function drawBill(ctx: CanvasRenderingContext2D, art: Sheet, t: number, mouth: string, lean: number, comes = false): void {
  const [from, to] = writing(t);
  const up = held(t, LOOKS_UP, LOOKS_DOWN, .42);
  const writes = held(t, from, to, .16);
  // Word after word along the line, then back to where the painting has his pencil.
  const along = 7 * smoothstep(0, 1, (t - from) / (to - from)) * (1 - smoothstep(to + .1, to + .6, t));
  const word = Math.abs(Math.sin((t - from) * 4.1));
  const stroke = writes * word * (Math.sin((t - from) * 21) + .7 * Math.sin((t - from) * 33.7));
  const raised = held(t, to + .06, to + .62, .2);

  if (comes) place(ctx, art, BILL['behind.head']);
  ctx.save();
  ctx.translate(COLLAR[0], COLLAR[1] - 2 * up);
  ctx.rotate((.55 * lean - 1.7 * up + .16 * sway(t, .19, 4) * smoothstep(1.3, 2.2, t)) * DEGREE);
  ctx.translate(-COLLAR[0], -COLLAR[1]);
  place(ctx, art, BILL.head);
  place(ctx, art, BILL[`mouth.${nearestMouth(mouth, BILL_MOUTHS)}`]);
  ctx.restore();
  if (comes) return;
  hinged(ctx, art, BILL.arm, WRIST, (.42 * stroke - .55 * raised) * DEGREE, along, -.8 * raised);
}

// --- The Chief: his welcome

/** Where his jaw rests on his collar, what the whistle hangs from, and where the chain of his watch leaves his hand. */
const CHIN: Pivot = [214, 226];
const KNOT: Pivot = [305, 411];
const CHAIN_TOP = 286;
/** The middle of the watch's dial, which he holds a little turned, and seen a little from above. */
const DIAL: Pivot = [423.9, 251.6];

/** He looks at his watch soon after you come in, then again every so often: from when, until when. */
function checking(nth: number): readonly [from: number, to: number] {
  if (nth <= 0) return [.95, 2.3];
  const from = 4 + (nth - 1 + .1 + .3 * hash2(nth, 7, 29)) * 6.5;
  return [from, from + 1 + .7 * hash2(nth, 9, 29)];
}

/** His moustache blown up by what he thinks of it, `since` seconds ago: it flutters before it falls back. */
const huff = (since: number): number =>
  smoothstep(0, .09, since) * (1 - smoothstep(.34, .7, since)) * (1 - .32 * (1 + Math.sin(since * 52)) * smoothstep(.1, .2, since));

/** The hand that counts the seconds, which the painting does not have: it stops at each of them. */
function secondHand(ctx: CanvasRenderingContext2D, t: number): void {
  const at = t + 17, whole = Math.floor(at);
  ctx.save();
  ctx.translate(DIAL[0], DIAL[1]);
  ctx.rotate(-.12);
  ctx.scale(1, .9);
  ctx.rotate((whole + smoothstep(0, .07, at - whole) + .3 * swung(at - whole - .05, 7, 22)) * 6 * DEGREE);
  ctx.strokeStyle = '#7d2117';
  ctx.lineWidth = 1.1;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, 5.5);
  ctx.lineTo(0, -20);
  ctx.stroke();
  ctx.restore();
}

/** He holds up two fingers and his watch for as long as you stay: his eyes go from you to the one, and back. */
export function drawWelcome(ctx: CanvasRenderingContext2D, art: Sheet, t: number): void {
  const nth = t < 4 ? 0 : 1 + Math.floor((t - 4) / 6.5);
  const [from, to] = checking(nth);
  const look = held(t, from, to, .1), leans = held(t, from - .06, to + .2, .34);
  const lids = Math.max(lidsDown(t - to), lidsDown(t - to - 1.9), .34 * look);
  const sighs = nth === 0 || hash2(nth, 3, 29) > .35;
  const puff = sighs ? huff(t - to - .42) : 0;
  // A look is over well before the next, but what hangs from him is still moved by the one before.
  const [fromBefore, toBefore] = nth > 0 ? checking(nth - 1) : [Infinity, Infinity];
  const shaken = 2.4 * swung(t, .66, .6) + 2.6 * (swung(t - to - .5, .66, .5) + swung(t - toBefore - .5, .66, .5));
  const drawn = .011 * (swung(t - from - .2, .42, .5) + swung(t - fromBefore - .2, .42, .5));
  const stirs = smoothstep(0, 1, t);

  ctx.save();
  ctx.translate(CHIN[0], CHIN[1]);
  ctx.rotate((1.3 * leans - .5 * puff + .2 * sway(t, .17, 6) * stirs) * DEGREE);
  ctx.translate(-CHIN[0], -CHIN[1]);
  place(ctx, art, CHIEF.head);
  for (const eye of ['near', 'far']) {
    place(ctx, art, CHIEF[`${eye}.look.${step(look, 2)}`]);
    place(ctx, art, CHIEF[`${eye}.lid.${step(lids, 3)}`]);
  }
  place(ctx, art, CHIEF[`huff.${step(puff, 3)}`]);
  ctx.restore();
  hinged(ctx, art, CHIEF.whistle, KNOT, (shaken + .35 * sway(t, .31, 3) * stirs) * DEGREE);
  const aside = drawn + .004 * sway(t, .23, 8) * stirs;
  ctx.save();
  ctx.transform(1, 0, aside, 1, -aside * CHAIN_TOP, 0);
  place(ctx, art, CHIEF.chain);
  ctx.restore();
  secondHand(ctx, t);
}

// --- The Chief: the door

/** Where his arm comes out of his shoulder, the way it points, and how far along it his cuff is. */
const SHOULDER: Pivot = [246, 250];
const POINTS = -22.9 * DEGREE;
const TO_CUFF = 119;
/** How far he draws his arm back before he throws it out. */
const DRAWN = 24;
/** The cord hangs from here. */
const CORD_TOP = 190;
/** His breath lasts as long as the recorded whistle. */
const BLAST = .74;
/** His arm is out by then. */
const THROWN = .16;
const INSISTS_FROM = 6.2, INSISTS_FOR = 4.8;

/** When he throws his arm out once more: twice after the whistle, then whenever you are still there. */
const insists = (nth: number): number =>
  nth === 0 ? 1.66 : nth === 1 ? 2.4 : INSISTS_FROM + (nth - 2 + .15 + .6 * hash2(nth, 11, 31)) * INSISTS_FOR;

/** How far back his arm is, `since` seconds after it began to fly out: a little beyond 0 for a moment, then still. */
const flying = (since: number): number =>
  since < THROWN ? 1 - (Math.max(0, since) / THROWN) ** 2 : -.45 * swung(since - THROWN, 2.6, 8.5);

/**
 * He blows you out of his station: his cheek is full as long as the whistle is heard, and his arm shoots out to the
 * door. `hushed` is when the whistle was cut short, if it was.
 */
export function drawDoor(ctx: CanvasRenderingContext2D, art: Sheet, t: number, hushed = Infinity): void {
  const nth = t < insists(1) - .3 ? 0 : t < INSISTS_FROM ? 1 : 2 + Math.floor((t - INSISTS_FROM) / INSISTS_FOR);
  const since = t - insists(nth);
  const back = t < 1 ? flying(t) : .26 * smoothstep(-.28, 0, since) * flying(since);
  const settled = smoothstep(.7, 1.6, t);
  const full = held(t, -.09, Math.min(BLAST, hushed) + .16, .16) * (.9 + .1 * Math.sin(t * 61));
  const far = DRAWN * back + .5 * sway(t, .19, 11) * settled;

  ctx.save();
  ctx.translate(SHOULDER[0], SHOULDER[1]);
  ctx.rotate((8 * back + .28 * sway(t, .23, 9) * settled) * DEGREE + POINTS);
  ctx.save();
  ctx.translate(-far, 0);
  ctx.rotate(-POINTS);
  ctx.translate(-SHOULDER[0], -SHOULDER[1]);
  place(ctx, art, CHIEF.pointing);
  ctx.restore();
  ctx.scale(1 - far / TO_CUFF, 1);
  ctx.rotate(-POINTS);
  ctx.translate(-SHOULDER[0], -SHOULDER[1]);
  place(ctx, art, CHIEF.sleeve);
  ctx.restore();
  place(ctx, art, CHIEF.shoulder);

  place(ctx, art, CHIEF['behind.cord']);
  // His cord is still moved by the time before.
  const shaken = swung(since - .05, 1.1, .9) + (nth > 0 ? swung(t - insists(nth - 1) - .05, 1.1, .9) : 0);
  const swing = .08 * swung(t, 1.1, .85) + .02 * shaken + .004 * sway(t, .3, 4), hop = .11 * swung(t, 2.5, 4);
  ctx.save();
  ctx.transform(1, 0, swing, 1 - hop, -swing * CORD_TOP, hop * CORD_TOP);
  place(ctx, art, CHIEF.cord);
  ctx.restore();
  place(ctx, art, CHIEF.wrist);
  place(ctx, art, CHIEF[`cheek.${step(full, 4)}`]);
  const lids = step(Math.max(lidsDown(t - 1.2), t > 2.6 ? blink(t, 23) : 0), 3);
  place(ctx, art, CHIEF[`door.near.lid.${lids}`]);
  place(ctx, art, CHIEF[`door.far.lid.${lids}`]);
}

// --- Under the shutter, after two: the hands

/** Where a finger leaves the hand, where it bends, and where it touches the ground. */
type Finger = readonly [root: Pivot, joint: Pivot, tip: Pivot];
type Side = 'left' | 'right';
const FINGERS = LAYOUT.fingers as unknown as Readonly<Record<Side, readonly Finger[]>>;
/** When each hand claws for the first time, how long until the next, and the corner of the shade it can go back into. */
const CLAWS: Readonly<Record<Side, { readonly first: number; readonly every: number; readonly seed: number; readonly shade: Pivot }>> = {
  left: { first: .5, every: 3.3, seed: 4, shade: [412, 1114] },
  right: { first: 2.2, every: 3.7, seed: 5, shade: [545, 1111.6] },
};
/** One finger after the other. */
const NEXT_FINGER = .11;
/** How far a finger reaches, and how far it drags back. */
const REACH = 7, DRAG = 6.5;
/** Seconds: when a finger digs in, when it drags back, when it lets go, and when nothing is left of its furrow. */
const DIGS = .28, DRAGS = .42, DRAGGED = 1.1, LETS_GO = 1.35, RESTS = 1.95, FILLED = 2.3;
/** The second hand goes back this far into the dark when you bend down, and comes out again. */
const HIDDEN: Pivot = [-7, -33];
const HIDES = .16, COMES = .28, IS_OUT = 1.2;
/** From then on it has forgotten that you did. */
export const STARTLED = 4;

/** How far into the dark it is, 0 to 1: gone at a snap, back with more and more care. */
const hiding = (looked: number): number =>
  smoothstep(0, HIDES, looked) * (1 - Math.min(1, Math.max(0, (looked - COMES) / (IS_OUT - COMES)))) ** 2;

/** The `nth` finger of a hand that began to claw `since` seconds ago: how far forward it is (-1 dragged back), and how high. */
function clawing(since: number, nth: number): readonly [forward: number, up: number] {
  const s = since - nth * NEXT_FINGER;
  return [
    smoothstep(0, DIGS, s) - 2 * smoothstep(DRAGS, DRAGGED, s) + smoothstep(LETS_GO, RESTS, s),
    Math.sin(Math.PI * Math.min(1, Math.max(0, s / DIGS))),
  ];
}

/** A finger of a hand that has gone `dx`, `dy`, its palm `down` so much: it bends as it reaches `forward` or is held `up`. */
function bent([root, joint, tip]: Finger, [forward, up]: readonly [number, number], [dx, dy]: Pivot, down: number): Finger {
  const far = (forward > 0 ? REACH : DRAG) * forward / Math.hypot(tip[0] - joint[0], tip[1] - joint[1]);
  const ax = far * (tip[0] - joint[0]), ay = far * (tip[1] - joint[1]);
  return [
    [root[0] + dx, root[1] + down],
    [joint[0] + dx + .35 * ax, joint[1] + .5 * (dy + down) + .35 * ay - 1.4 * up + (forward > 0 ? .6 : 3.4) * forward],
    [tip[0] + dx + ax, tip[1] + dy + ay - 2.6 * up],
  ];
}

/** Part of a finger, painted from `a` to `b`, drawn from `c` to `d`: as long as that takes, and as thick as it is painted. */
function stretched(ctx: CanvasRenderingContext2D, art: Sheet, piece: Piece | undefined, a: Pivot, b: Pivot, c: Pivot, d: Pivot): void {
  const was = Math.atan2(b[1] - a[1], b[0] - a[0]), is = Math.atan2(d[1] - c[1], d[0] - c[0]);
  ctx.save();
  ctx.translate(c[0], c[1]);
  ctx.rotate(is);
  ctx.scale(Math.hypot(d[0] - c[0], d[1] - c[1]) / Math.hypot(b[0] - a[0], b[1] - a[1]), 1);
  ctx.rotate(-was);
  ctx.translate(-a[0], -a[1]);
  place(ctx, art, piece);
  ctx.restore();
}

/** What a finger leaves in the gravel, which shows from where it dug in up to where it is now. */
function furrow(ctx: CanvasRenderingContext2D, art: Sheet, piece: Piece | undefined, upTo: number): void {
  if (!piece) return;
  const [sx, sy, w, h, left, top, fine = 1] = piece;
  const hidden = Math.min(h / fine - 1, Math.max(0, upTo - top));
  place(ctx, art, [sx, sy + hidden * fine, w, h - hidden * fine, left, top + hidden, fine]);
}

/** A hand goes back into the shade of the shutter, which is painted on it where it was: the more so the further `back` it is. */
function darkens(ctx: CanvasRenderingContext2D, [left, top]: Pivot, back: number): void {
  const dark = ctx.createLinearGradient(0, top, 0, top + 6 + Math.min(20, .6 * back));
  dark.addColorStop(0, `rgba(13,14,13,${.95 * Math.min(1, back / 3)})`);
  dark.addColorStop(1, 'rgba(13,14,13,0)');
  ctx.fillStyle = dark;
  ctx.fillRect(left, top - 4, 110, 34);
}

function drawHand(ctx: CanvasRenderingContext2D, art: Sheet, side: Side, t: number, looked: number): void {
  const { first, every, seed, shade } = CLAWS[side];
  const nth = Math.max(0, Math.floor((t - first) / every));
  const since = t - first - (nth + .2 * hash2(nth, 3, seed)) * every;
  const hides = hiding(looked);
  // It was at something when you bent down: it drops it, and once it is out again it digs in at once.
  const own = 1 - smoothstep(0, HIDES, looked) + smoothstep(STARTLED - .7, STARTLED, looked), again = looked - IS_OUT + .3;
  const moves = FINGERS[side].map((_, n) => {
    const [forward, up] = clawing(since, n), [further, higher] = clawing(again, n);
    return [own * forward + further, own * up + higher] as const;
  });
  const by: Pivot = [HIDDEN[0] * hides, HIDDEN[1] * hides];
  const down = by[1] + 2.6 * moves.reduce((sum, [forward]) => sum + forward, 0) / moves.length;
  const fingers = FINGERS[side].map((finger, n) => bent(finger, moves[n]!, by, down));

  place(ctx, art, SHUTTER[`ground.${side}`]);
  for (const [fresh, began] of [[own, since], [1, again]] as const) {
    fingers.forEach(([, , [, end]], n) => {
      const s = began - n * NEXT_FINGER;
      if (s < DRAGS || s > FILLED) return;
      ctx.globalAlpha = fresh * (1 - smoothstep(RESTS, FILLED, s));
      furrow(ctx, art, SHUTTER[`${side}.${n}.furrow`], end - by[1]);
    });
  }

  ctx.globalAlpha = 1 - hides;
  place(ctx, art, SHUTTER[`${side}.shade`], by[0], down);
  ctx.globalAlpha = 1;
  place(ctx, art, SHUTTER[`${side}.palm`], by[0], down);
  fingers.forEach(([from, bend, end], n) => {
    const [root, joint, tip] = FINGERS[side][n]!;
    stretched(ctx, art, SHUTTER[`${side}.${n}.root`], root, joint, from, bend);
    stretched(ctx, art, SHUTTER[`${side}.${n}.tip`], joint, tip, bend, end);
  });
  if (down < 0) darkens(ctx, shade, -down);
}

/** The hands that wait behind the shutter: each reaches, digs in, drags back. `looked` is how long ago you bent down to see. */
export function drawHands(ctx: CanvasRenderingContext2D, art: Sheet, t: number, looked = Infinity): void {
  drawHand(ctx, art, 'left', t, Infinity);
  drawHand(ctx, art, 'right', t, looked);
  // What has gone back behind the steel is not seen.
  place(ctx, art, SHUTTER['over.hands']);
}

// --- Under the shutter, before two: his boots

/** His heel, which stays down while his toe taps. */
const HEEL_DOWN: Pivot = [545, 522];
/** What a toe does to the sum it is helping with: so many taps, then it waits. */
const TAP = .36, ADDS_EVERY = 5.2;
/** The drop hangs from here, and falls there, in so many seconds. */
const DRIPS: Pivot = [555, 486], LANDS = 526.5, FALL = .24;
const DRIPS_EVERY = 4.7, DRIES = 2.2;

/** How high his toe is, 0 to 1: it rises at leisure and slaps down. */
function tapping(t: number): number {
  const nth = Math.floor(t / ADDS_EVERY), since = t - (nth + .2 + .2 * hash2(nth, 3, 41)) * ADDS_EVERY;
  const beat = Math.floor(since / TAP), at = since / TAP - beat;
  if (beat < 0 || beat > 2 + Math.round(hash2(nth, 5, 41))) return 0;
  return smoothstep(0, .5, at) * (1 - smoothstep(.52, .74, at)) * (1 - .18 * hash2(beat, nth, 43));
}

/** A drop, `since` seconds after it let go: it gathers, falls, and breaks. What it wetted takes a while to dry. */
function drip(ctx: CanvasRenderingContext2D, since: number): void {
  const [x, top] = DRIPS;
  const gathers = smoothstep(-.6, -.05, since), gone = since - FALL;
  if (gone < 0) {
    const fallen = Math.max(0, since / FALL) ** 2, y = top + (LANDS - top) * fallen;
    streak(ctx, x, y - 1.4 - 6 * fallen, x, y, 1.4 * gathers);
    return;
  }
  ctx.save();
  ctx.translate(x, LANDS);
  ctx.scale(1, .26);
  const spread = 1.5 + 4.5 * smoothstep(0, .4, gone), wet = ctx.createRadialGradient(0, 0, 0, 0, 0, spread);
  wet.addColorStop(.55, `rgba(30,20,18,${.42 * (1 - smoothstep(.5, DRIES, gone))})`);
  wet.addColorStop(1, 'rgba(30,20,18,0)');
  ctx.fillStyle = wet;
  ctx.fillRect(-spread, -spread, 2 * spread, 2 * spread);
  // The lamp is behind him on the left: the ring shines on that side.
  const wide = 1.2 + 15 * gone, lit = ctx.createLinearGradient(-wide, -wide, wide, wide);
  lit.addColorStop(0, `rgba(255,222,160,${.6 * (1 - smoothstep(.06, .42, gone))})`);
  lit.addColorStop(.75, 'rgba(255,222,160,0)');
  ctx.strokeStyle = lit;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(0, 0, wide, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
  for (const [aside, up] of [[-21, 38], [6, 54], [24, 33]] as const) {
    const high = (at: number) => up * at - 200 * at * at;
    if (high(gone) > 0) streak(ctx, x + aside * (gone - .02), LANDS - high(gone - .02), x + aside * gone, LANDS - high(gone), .9);
  }
}

/** Water that catches the lamp: brighter at its head than along its tail. */
function streak(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, width: number): void {
  const shine = ctx.createLinearGradient(x0, y0, x1, y1);
  shine.addColorStop(0, 'rgba(255,214,140,.15)');
  shine.addColorStop(1, 'rgba(255,241,212,.95)');
  ctx.strokeStyle = shine;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
}

/** Gérard adds up his column: a toe taps, and between his boots a drop falls, then another. */
export function drawBoots(ctx: CanvasRenderingContext2D, art: Sheet, t: number): void {
  const lifts = tapping(t);
  place(ctx, art, SHUTTER['behind.boot']);
  hinged(ctx, art, SHUTTER.boot, HEEL_DOWN, 4.2 * lifts * DEGREE);
  place(ctx, art, SHUTTER['over.boot']);
  const now = Math.floor(t / DRIPS_EVERY);
  // The pair before may still be drying.
  for (const nth of now > 0 ? [now - 1, now] : [0]) {
    const one = (nth + .2 + .2 * hash2(nth, 7, 47)) * DRIPS_EVERY, other = one + .75 + .5 * hash2(nth, 9, 47);
    for (const from of [one, other]) if (t > from - .6 && t < from + FALL + DRIES) drip(ctx, t - from);
  }
}
