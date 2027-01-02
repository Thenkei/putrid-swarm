// The rabbit with its teeth in Hugo's sleeve, taken apart so that it can fight (tools/orchard-fight.py). Its jaws and the
// forepaw with its claws in the cloth stay where they were painted; the rest of it hauls, shakes and kicks about them in
// bursts, and hangs there in between, breathing. What is loose on it comes late: each ear, the tail, the hind legs follow
// what carries them as a thing on a spring does. All of it is a function of the seconds since it bit and of the pulls.
// Coordinates are pixels of the guard cel it was cut from (orchard_cels_guard, 527 x 640).

import type { Piece, Pieces, Pivot, Sheet } from './cutout';
import { DEGREE, place } from './cutout';
import { hash2, smoothstep } from './noise';
import { drawBent, swivelled, type Bend } from './orchard-bend';
import LAYOUT from './orchard-fight.json';

export const FIGHT_SPRITE = 'orchard_fight';
export const FIGHT_PIECES = LAYOUT.pieces as unknown as Pieces;

/** What never moves: its teeth. Everything else turns about them. */
const JAWS: Pivot = [268, 284];
const EYE: Pivot = [241, 235];
/** The middle of the flank that its breath fills. */
const FLANK: Pivot = [104, 268];
const HINGE = {
  nearEar: [199, 193], farEar: [222, 174], tail: [46, 388], shin: [94, 372], sole: [69, 455], farFoot: [116, 402],
} as const satisfies Record<string, Pivot>;

/** How it hangs at one moment. Turns are in degrees, clockwise: its back turned that way goes up and to the left. */
export interface Pose {
  /** About the jaws: its skull, its back, and its rump, which comes after. */
  readonly head: number;
  readonly back: number;
  readonly rump: number;
  /** Pixels its body is drawn out, away from the jaws. */
  readonly pull: number;
  /** Pixels its flank swells by. */
  readonly breath: number;
  /** Each ear at its root, and how much further at its tip. */
  readonly nearEar: Pivot;
  readonly farEar: Pivot;
  readonly tail: number;
  /** The near hind leg, how far it is thrust out (1 as it was painted), the foot folded against it, and the far foot. */
  readonly shin: number;
  readonly thrust: number;
  readonly sole: number;
  readonly farFoot: number;
  /** Its eye: 0 open, .5 narrowed, 1 shut. */
  readonly lids: number;
}

export const PAINTED: Pose = {
  head: 0, back: 0, rump: 0, pull: 0, breath: 0, nearEar: [0, 0], farEar: [0, 0], tail: 0, shin: 0, thrust: 1, sole: 0, farFoot: 0, lids: 0,
};

// ---------------------------------------------------------------- what it does

/** One thing it does: from 0 to 1 of its time, what it asks of each part of its body. */
interface Move {
  readonly seconds: number;
  /** When it jerks hardest, in the same 0 to 1: the wound throws drops. */
  readonly jerk: number;
  readonly head?: (u: number) => number;
  readonly back?: (u: number) => number;
  readonly pull?: (u: number) => number;
  readonly shin?: (u: number) => number;
  readonly thrust?: (u: number) => number;
  readonly sole?: (u: number) => number;
  readonly lids?: (u: number) => number;
}
type Part = Exclude<keyof Move, 'seconds' | 'jerk'>;

/** Up between `a` and `b`, held, and down again between `c` and `d`. */
const held = (u: number, a: number, b: number, c: number, d: number): number => smoothstep(a, b, u) * (1 - smoothstep(c, d, u));
/** From side to side, `times` times, growing and then let go. */
const wag = (u: number, times: number): number => Math.sin(Math.PI * 2 * times * u) * held(u, 0, .22, .72, 1);

const MOVES = {
  /** It drags backwards with all its weight, its hind feet set against the sleeve. */
  haul: {
    seconds: .28, jerk: .42,
    head: u => -2.6 * held(u, 0, .4, .6, 1), back: u => 6.5 * held(u, 0, .42, .62, 1),
    pull: u => -4 * held(u, 0, .14, .14, .3) + 10 * held(u, .14, .46, .6, 1),
    shin: u => 9 * held(u, 0, .4, .6, 1), sole: u => 16 * held(u, .1, .45, .6, 1), lids: u => .5 * held(u, .1, .35, .7, 1),
  },
  /** The same, and it does not let go: it trembles with it. */
  strain: {
    seconds: .56, jerk: .24,
    head: u => (-2.8 + .5 * Math.sin(u * 38)) * held(u, 0, .2, .8, 1), back: u => (6 + .7 * Math.sin(u * 33)) * held(u, 0, .22, .82, 1),
    pull: u => -4 * held(u, 0, .07, .07, .16) + (11 + 1.2 * Math.sin(u * 43)) * held(u, .07, .26, .8, 1),
    shin: u => 11 * held(u, 0, .22, .8, 1), sole: u => 20 * held(u, .05, .26, .8, 1), lids: u => held(u, .05, .2, .84, 1),
  },
  /** From side to side, as a dog kills a rat. */
  shake: {
    seconds: .38, jerk: .36,
    head: u => 5.2 * wag(u, 2), back: u => 8 * wag(u, 2), pull: u => 3 * held(u, 0, .2, .8, 1), lids: u => held(u, .04, .16, .84, 1),
  },
  /** Longer and smaller: it will not open its mouth. */
  worry: {
    seconds: .5, jerk: .3,
    head: u => 4.4 * wag(u, 3), back: u => 5.5 * wag(u, 3), pull: u => 4 * held(u, 0, .2, .8, 1), lids: u => .5 * held(u, .04, .14, .86, 1),
  },
  /** Both hind legs gathered under it, and off the arm. */
  kick: {
    seconds: .32, jerk: .46,
    head: u => 2 * held(u, .3, .45, .6, 1), back: u => -5 * held(u, 0, .28, .3, .44) + 7.5 * held(u, .32, .5, .62, 1),
    pull: u => -7 * held(u, 0, .26, .3, .42) + 10 * held(u, .32, .46, .64, 1),
    shin: u => 15 * held(u, 0, .28, .32, .44) - 17 * held(u, .34, .46, .62, 1), thrust: u => -.12 * held(u, 0, .28, .32, .42) + .12 * held(u, .34, .46, .62, 1),
    sole: u => -28 * held(u, 0, .28, .32, .44) + 24 * held(u, .34, .48, .62, 1),
  },
} as const satisfies Record<string, Move>;

interface Step { readonly move: Move; readonly at: number; readonly strength: number }
const step = (name: keyof typeof MOVES, at: number, strength = 1): Step => ({ move: MOVES[name], at, strength });

/** What it goes through in one burst: each move starts before the last one is over. */
const BURSTS: readonly (readonly Step[])[] = [
  [step('haul', 0), step('shake', .19), step('kick', .48)],
  [step('worry', 0), step('kick', .4, 1.1)],
  [step('kick', 0), step('kick', .23, .85), step('haul', .48, 1.1)],
  [step('strain', 0), step('shake', .46, .9)],
  [step('shake', 0), step('haul', .32, 1.15), step('kick', .52, .9)],
  [step('haul', 0, .8), step('haul', .2, 1.2), step('worry', .4, .9)],
];

interface Burst { readonly at: number; readonly steps: readonly Step[]; readonly strength: number }

/** The whole fight: one burst after another, never the same twice running, and between them a stillness of no fixed length.
 *  There are more of them than the infection leaves him time for. */
const FIGHT: readonly Burst[] = (() => {
  const bursts: Burst[] = [];
  // The blow of its leap is over by then.
  let at = .36;
  let which = 0;
  for (let nth = 0; nth < 48; nth++) {
    const steps = BURSTS[which]!;
    bursts.push({ at, steps, strength: nth === 0 ? 1 : .85 + hash2(nth, 5, 41) * .25 });
    at += Math.max(...steps.map(one => one.at + one.move.seconds)) + .2 + hash2(nth, 7, 41) ** 2 * .3;
    which = (which + 1 + Math.floor(hash2(nth, 3, 41) * (BURSTS.length - 1))) % BURSTS.length;
  }
  return bursts;
})();

/** Which burst it is in, or has just come out of: -1 before the first. */
function burstAt(t: number): number {
  let nth = -1;
  while (nth + 1 < FIGHT.length && FIGHT[nth + 1]!.at <= t) nth++;
  return nth;
}

/** What it asks of one part of itself at `t`. */
function effort(t: number, part: Part): number {
  const burst = FIGHT[burstAt(t)];
  if (!burst) return 0;
  return burst.steps.reduce((sum, { move, at, strength }) => {
    const u = (t - burst.at - at) / move.seconds;
    return u > 0 && u < 1 ? sum + (move[part]?.(u) ?? 0) * strength * burst.strength : sum;
  }, 0);
}

/** It never comes to rest twice in the same place. */
function settled(t: number, seed: number, by: number): number {
  const nth = burstAt(t);
  const place = (n: number): number => (n < 0 ? 0 : (hash2(n, seed, 43) * 2 - 1) * by);
  return place(nth - 1) + (place(nth) - place(nth - 1)) * (nth < 0 ? 0 : smoothstep(.05, .5, t - FIGHT[nth]!.at));
}

/** The leap ends on the sleeve: its jaws are stopped, and the rest of it comes on. */
const landed = (t: number): number => -13 * Math.exp(-7.5 * Math.max(0, t)) * Math.cos(Math.PI * 2 * 3.1 * Math.max(0, t));

/** One pull of the arm: out in three pictures, back in a quarter of a second, and a little past its place. */
const yank = (since: number): number =>
  (since < 0 ? 0 : since < .05 ? smoothstep(0, .05, since) : Math.exp(-8 * (since - .05)) * Math.cos(Math.PI * 2 * 1.9 * (since - .05)));
/** What is left of its strength to hold itself up with, after one: it hangs lower, and drags itself back. */
const wearied = (since: number): number => (since < 0 ? 0 : smoothstep(0, .12, since) * Math.exp(-1.1 * since));

const ofAll = (tugs: readonly number[], t: number, one: (since: number) => number): number => tugs.reduce((sum, tug) => sum + one(t - tug), 0);
/** It winces at each pull, and through a series of them it does not open its eye. */
const winced = (t: number, tugs: readonly number[]): number => Math.max(0, ...tugs.map(tug => held(t - tug, .02, .06, .3, .42)));
const hanging = (t: number, tugs: readonly number[]): number => Math.min(1, ofAll(tugs, t, wearied) * .3);

/** Nearly `v`, and never past `most`: what is asked of it beyond that is lost in its neck. */
const within = (v: number, most: number): number => v / (1 + (v / most) ** 4) ** .25;

interface Body { readonly head: number; readonly back: number; readonly pull: number }

function bodyAt(t: number, tugs: readonly number[]): Body {
  const drawn = ofAll(tugs, t - .02, yank);
  const low = hanging(t, tugs);
  const back = effort(t, 'back') * (1 - .35 * low) + settled(t, 1, 1.6) + landed(t) - 5 * drawn - 6 * low;
  return {
    head: within(effort(t, 'head') + landed(t) * .2 - 2 * drawn - 1.4 * low + settled(t, 2, .7), 5),
    back: within(back, back > 0 ? 8.5 : 13.5),
    pull: within(effort(t, 'pull') + 13 * drawn + 5 * low + landed(t) * .5, 22),
  };
}

/** What is loose: how many times a second it swings by itself, and how soon it settles. */
const LOOSE = {
  nearEar: { rate: 3.3, settles: 9 }, nearTip: { rate: 4.6, settles: 10 }, farEar: { rate: 4.1, settles: 11 }, farTip: { rate: 5.4, settles: 12 },
  tail: { rate: 5, settles: 13 }, legs: { rate: 3.7, settles: 12 }, farFoot: { rate: 2.9, settles: 8 },
} as const;
type LooseThing = keyof typeof LOOSE;
const LOOSE_THINGS = Object.keys(LOOSE) as readonly LooseThing[];
/** Long enough for a knock to have died out of every one of them. */
const MEMORY = .6;
const TICK = 1 / 120;

/** What each hangs from: an ear from the skull, its tip from the ear, the rest from the back. */
function carrier(thing: LooseThing, body: Body, at: { readonly nearEar: number; readonly farEar: number }): number {
  if (thing === 'nearEar' || thing === 'farEar') return body.head * 2 + body.back * .6;
  if (thing === 'nearTip') return at.nearEar;
  return thing === 'farTip' ? at.farEar : body.back;
}

/** How far each loose thing is behind what it hangs from, in degrees: it is let swing through the last half second. */
function trailing(t: number, tugs: readonly number[]): Readonly<Record<LooseThing, number>> {
  const at = {} as Record<LooseThing, number>;
  const speed = {} as Record<LooseThing, number>;
  let body = bodyAt(t - MEMORY, tugs);
  for (const thing of LOOSE_THINGS) {
    at[thing] = carrier(thing, body, at);
    speed[thing] = 0;
  }
  for (let i = Math.round(MEMORY / TICK) - 1; i >= 0; i--) {
    body = bodyAt(t - i * TICK, tugs);
    for (const thing of LOOSE_THINGS) {
      const { rate, settles } = LOOSE[thing];
      const turning = Math.PI * 2 * rate;
      speed[thing] += ((carrier(thing, body, at) - at[thing]) * turning * turning - speed[thing] * 2 * settles) * TICK;
      at[thing] += speed[thing] * TICK;
    }
  }
  const behind = { ...at };
  for (const thing of LOOSE_THINGS) behind[thing] -= carrier(thing, body, at);
  return behind;
}

/** How it hangs `t` seconds after its teeth closed; `tugs` are the seconds at which the arm was pulled. */
export function fighting(t: number, tugs: readonly number[]): Pose {
  const body = bodyAt(t, tugs);
  const loose = trailing(t, tugs);
  const low = hanging(t, tugs);
  return {
    ...body,
    rump: bodyAt(t - .035, tugs).back * 1.25,
    breath: 1.1 + 1.4 * Math.sin(Math.PI * 2 * 4.2 * t + .9 * Math.sin(2.3 * t)),
    nearEar: [loose.nearEar * 1.5 - 5 * low, loose.nearTip * 1.2],
    farEar: [loose.farEar * 1.3 - 4 * low, loose.farTip],
    tail: loose.tail * 1.6,
    shin: effort(t, 'shin') + loose.legs * 1.1 + settled(t, 4, 3) - 4 * low,
    thrust: 1 + effort(t, 'thrust'),
    sole: effort(t, 'sole') + loose.legs * .8 + settled(t, 5, 5) + 8 * low,
    farFoot: loose.farFoot * 1.1 + effort(t - .025, 'shin') * 1.1,
    lids: Math.max(Math.min(1, effort(t, 'lids')), .5 * winced(t, tugs)),
  };
}

/** What the arm gives by, in pixels of the stage and in radians: it is wrenched away at each pull, and dragged about by what hangs from it. */
export function wrenched(t: number, tugs: readonly number[]): { readonly x: number; readonly y: number; readonly turn: number } {
  const away = ofAll(tugs, t, yank);
  const weight = effort(t, 'pull');
  return { x: 26 * away - .6 * weight, y: -20 * away + .35 * weight, turn: .03 * away + effort(t, 'head') * .0011 };
}

/** When it jerks hard, in the whole fight. */
const JERKS: readonly number[] = FIGHT.flatMap(burst => burst.steps.map(({ move, at }) => burst.at + at + move.jerk * move.seconds)).sort((a, b) => a - b);
/** How many times it has by then. */
export const jerks = (t: number): number => JERKS.filter(at => at <= t).length;

// ---------------------------------------------------------------- how it is drawn

/** How far the body is turned at that distance from its jaws: the skull is stiff, the neck bends, the rump comes after. */
const turnAt = (pose: Pose, far: number): number =>
  pose.head + (pose.back - pose.head) * smoothstep(92, 205, far) + (pose.rump - pose.back) * smoothstep(190, 330, far);

/** Where a point of its body is. */
function inBody(pose: Pose): Bend {
  return (x, y) => {
    const far = Math.hypot(x - JAWS[0], y - JAWS[1]);
    const swell = Math.hypot(x - FLANK[0], y - FLANK[1]) / 105;
    const breath = swell < 1 ? pose.breath * 4 * (1 - swell) / 105 : 0;
    return swivelled(x + (x - FLANK[0]) * breath, y + (y - FLANK[1]) * breath, JAWS, turnAt(pose, far), 1 + pose.pull * smoothstep(60, 240, far) / Math.max(1, far));
  };
}

/** The foreleg: its claws stay in the sleeve, and it is stretched as far as its shoulder goes. */
function inForeleg(pose: Pose): Bend {
  const body = inBody(pose);
  return (x, y) => {
    const along = smoothstep(4, 62, (206 - x) * .93 + (318 - y) * .36);
    const [bx, by] = body(x, y);
    return [x + (bx - x) * along, y + (by - y) * along];
  };
}

/** An ear: stiff at its root, and bent more and more towards its tip. */
function inEar(pose: Pose, hinge: Pivot, [root, tip]: Pivot, long: number): Bend {
  const [hx, hy] = inBody(pose)(...hinge);
  const head = turnAt(pose, Math.hypot(hinge[0] - JAWS[0], hinge[1] - JAWS[1]));
  return (x, y) => {
    const far = Math.hypot(x - hinge[0], y - hinge[1]);
    const [tx, ty] = swivelled(x, y, hinge, head + root * smoothstep(3, 34, far) + tip * smoothstep(.25 * long, long, far));
    return [tx + hx - hinge[0], ty + hy - hinge[1]];
  };
}

/** Goes to where a point of its body is, and turns with it. */
function carried(ctx: CanvasRenderingContext2D, pose: Pose, hinge: Pivot, degrees: number, long = 1): void {
  const [x, y] = inBody(pose)(...hinge);
  ctx.translate(x, y);
  ctx.rotate((turnAt(pose, Math.hypot(hinge[0] - JAWS[0], hinge[1] - JAWS[1])) + degrees) * DEGREE);
  ctx.scale(1, long);
  ctx.translate(-hinge[0], -hinge[1]);
}

function drawCarried(ctx: CanvasRenderingContext2D, art: Sheet, pose: Pose, piece: Piece | undefined, hinge: Pivot, degrees: number): void {
  ctx.save();
  carried(ctx, pose, hinge, degrees);
  place(ctx, art, piece);
  ctx.restore();
}

/** The near hind leg, and the foot folded against it. */
function drawHindLeg(ctx: CanvasRenderingContext2D, art: Sheet, pose: Pose): void {
  ctx.save();
  carried(ctx, pose, HINGE.shin, pose.shin, pose.thrust);
  place(ctx, art, FIGHT_PIECES.shin);
  const [x, y] = HINGE.sole;
  ctx.translate(x, y);
  ctx.rotate(pose.sole * DEGREE);
  ctx.translate(-x, -y);
  place(ctx, art, FIGHT_PIECES.sole);
  ctx.restore();
}

/** The sleeve as it was before its teeth were in it: the arm alone was painted torn. */
export const drawUnbitten = (ctx: CanvasRenderingContext2D, art: Sheet): void => place(ctx, art, FIGHT_PIECES.unbitten);

/** Where its teeth go in, how long a drop is seen for, and how fast it falls, in pixels of the cel. */
const WOUND: Pivot = [286, 296];
const FALL = { seconds: .55, pull: 1100 } as const;

/** A drop in the air, as round as `size` in front and drawn out `long` behind it. */
function drop(ctx: CanvasRenderingContext2D, size: number, long: number): void {
  ctx.beginPath();
  ctx.moveTo(-long, 0);
  ctx.quadraticCurveTo(-size, -size, 0, -size);
  ctx.arc(0, 0, size, -Math.PI / 2, Math.PI / 2);
  ctx.quadraticCurveTo(-size, size, -long, 0);
  ctx.fill();
  ctx.stroke();
}

/** The drops that leave the wound at each jerk and at each pull of the arm: up over the sleeve, away from its face, and down. */
export function drawDrops(ctx: CanvasRenderingContext2D, t: number, tugs: readonly number[]): void {
  if (t < 0) return;
  ctx.save();
  ctx.fillStyle = '#93240f';
  ctx.strokeStyle = '#5c170b';
  ctx.lineWidth = .5;
  // A drop takes its path from its place in this list: the pulls come last, so that one more changes none of those in the air.
  for (const [nth, at] of [...JERKS, ...tugs].entries()) {
    const since = t - at;
    if (since <= 0 || since >= FALL.seconds) continue;
    for (let i = 0; i < 9; i++) {
      const way = -1.15 + 1.5 * hash2(nth, i, 51);
      const speed = 200 + 420 * hash2(nth, i, 52);
      const [vx, vy] = [Math.cos(way) * speed, Math.sin(way) * speed + FALL.pull * since];
      const size = (.8 + 2.4 * hash2(nth, i, 53) ** 2) * (1 - smoothstep(.7, 1, since / FALL.seconds));
      ctx.save();
      ctx.translate(WOUND[0] + vx * since, WOUND[1] + (vy - FALL.pull * since / 2) * since);
      ctx.rotate(Math.atan2(vy, vx));
      drop(ctx, size, size + Math.hypot(vx, vy) * .022);
      ctx.restore();
    }
  }
  ctx.restore();
}

/** Draws the animal on the guard arm: whoever calls has set the scale, in pixels of the cel it was cut from. */
export function drawRabbitFight(ctx: CanvasRenderingContext2D, art: Sheet, pose: Pose): void {
  const pieces = FIGHT_PIECES;
  const { squares, cell } = LAYOUT;
  place(ctx, art, pieces.wound);
  place(ctx, art, pieces.sleeve);
  drawBent(ctx, art, pieces.farEar, squares.farEar, cell, inEar(pose, HINGE.farEar, pose.farEar, 118));
  drawCarried(ctx, art, pose, pieces.tail, HINGE.tail, pose.tail);
  drawCarried(ctx, art, pose, pieces.farFoot, HINGE.farFoot, pose.farFoot);
  drawBent(ctx, art, pieces.trunk, squares.trunk, cell, inBody(pose));
  if (pose.lids > .3) drawCarried(ctx, art, pose, pose.lids > .7 ? pieces.eyeShut : pieces.eyeNarrowed, EYE, 0);
  drawHindLeg(ctx, art, pose);
  drawBent(ctx, art, pieces.nearEar, squares.nearEar, cell, inEar(pose, HINGE.nearEar, pose.nearEar, 142));
  drawBent(ctx, art, pieces.foreleg, squares.foreleg, cell, inForeleg(pose));
}
