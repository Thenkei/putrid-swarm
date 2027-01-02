// Hugo's bitten hand, as it stops obeying him. Its fingers are cut apart (tools/orchard-hand.py): one or another jumps by
// itself once the infection has reached it, and later the whole hand closes, slowly, and is forced open again. They are
// small movements. Each finger bends about its own joints, and the veins drawn on it bend with it.
// Coordinates are pixels of orchard_arm_bitten, 210 x 640.

import { place, type Pieces, type Pivot, type Sheet } from './cutout';
import { hash2, smoothstep } from './noise';
import { drawBent, swivelled, type Bend } from './orchard-bend';
import layout from './orchard-hand.json';

export const HAND_SPRITE = 'orchard_hand';
export const HAND_PIECES = layout.pieces as unknown as Pieces;

/** The fingers, each in front of the next where they touch. */
const FINGERS = ['index', 'middle', 'ring', 'little', 'thumb'] as const;
type Finger = typeof FINGERS[number];
/** How far each finger is bent in: 0 as it was painted, 1 as far as it can go and still be that finger. */
export type Hand = Readonly<Record<Finger, number>>;

/** Where a finger grows out of the hand, the joint it bends at, and its end; then, bent in, how many pixels it is drawn back,
 * and the degrees its end turns about the joint, and the whole of it about its root. */
interface Bones { readonly root: Pivot; readonly joint: Pivot; readonly tip: Pivot; readonly drawn: number; readonly curl: number; readonly lean: number }

const BONES: Readonly<Record<Finger, Bones>> = {
  index: { root: [129, 76], joint: [128, 24], tip: [160, 11], drawn: 4.5, curl: 23, lean: 0 },
  middle: { root: [98, 76], joint: [92, 29], tip: [116, 27], drawn: 6, curl: 13, lean: 0 },
  ring: { root: [78, 80], joint: [74, 55], tip: [82, 52], drawn: 7.5, curl: 0, lean: 0 },
  little: { root: [59, 103], joint: [54, 82], tip: [63, 78], drawn: 7, curl: 0, lean: 4 },
  thumb: { root: [174, 126], joint: [190, 93], tip: [195, 68], drawn: 2, curl: -19, lean: -6 },
};
/** The tied arm was painted again, a little to the left. */
const TIED_ASIDE = -5.4;

// ---------------------------------------------------------------- what it does

/** What a finger takes with it: no hand moves the small ones one by one. */
const TAKES: Readonly<Partial<Record<Finger, Readonly<Partial<Record<Finger, number>>>>>> = {
  middle: { ring: .3 }, ring: { little: .45, middle: .2 }, little: { ring: .35 },
};
/** Seconds between two times the hand closes, and how late each finger is on the little one, which starts. */
const CLOSES = 5.2, LATE: Readonly<Record<Finger, number>> = { little: 0, ring: .1, middle: .22, index: .36, thumb: .5 };

/** Out in a tenth of a second, and back in half of one, a little past its place. */
const jumped = (since: number): number => (since < .1 ? smoothstep(0, .1, since) : Math.exp(-5.5 * (since - .1)) * Math.cos(5 * (since - .1)));

/** How far one finger has jumped at `time`, by itself or taken along. One jumps in each second, or none: a second has its jump only
 * once the infection has gone far enough for it. */
function jumping(finger: Finger, time: number, infection: number): number {
  const second = Math.floor(time);
  return [second - 1, second].reduce((sum, nth) => {
    const own = (seed: number): number => hash2(nth, seed, 61);
    // Never the one that jumped last.
    const one = FINGERS[(2 * nth + Math.round(own(1))) % FINGERS.length]!;
    const share = one === finger ? 1 : TAKES[one]?.[finger] ?? 0;
    const enough = .25 + .4 * own(2) ** 1.5, force = (.6 + .4 * own(3)) * smoothstep(enough, enough + .06, infection);
    return sum + share * force * jumped(time - nth - .8 * own(4) - (share < 1 ? .03 : 0));
  }, 0);
}

/** 1 when it has closed, which it does slowly, and 0 when he has forced it open again. */
function closed(time: number): number {
  const nth = Math.floor(time / CLOSES), since = time - nth * CLOSES - .8 * hash2(nth, 5, 61);
  return smoothstep(0, 2.6, since) * (1 - smoothstep(3.1, 3.9, since));
}

/** What the hand does without him, `infection` being how far it has come. `left` is what is left of its strength, 1 for all of it. */
export function unruly(time: number, infection: number, left: number): Hand {
  const grip = smoothstep(.6, .95, infection);
  const bent = (finger: Finger): number => left * Math.min(1, jumping(finger, time, infection) + grip * (.16 + .4 * closed(time - LATE[finger])));
  return { index: bent('index'), middle: bent('middle'), ring: bent('ring'), little: bent('little'), thumb: bent('thumb') };
}

// ---------------------------------------------------------------- how it is drawn

/** How far a point is from the line between two others. */
function away(x: number, y: number, [ax, ay]: Pivot, [bx, by]: Pivot): number {
  const along = Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)));
  return Math.hypot(x - ax - along * (bx - ax), y - ay - along * (by - ay));
}

/** Where a point of a finger goes when it is bent in `by` so much. */
function bentIn({ root, joint, tip, drawn, curl, lean }: Bones, by: number): Bend {
  const long = Math.hypot(joint[0] - root[0], joint[1] - root[1]);
  const [wx, wy] = [(joint[0] - root[0]) / long, (joint[1] - root[1]) / long];
  return (x, y) => {
    const end = smoothstep(-12, 12, away(x, y, root, joint) - away(x, y, joint, tip));
    const out = Math.max(end, smoothstep(0, long, (x - root[0]) * wx + (y - root[1]) * wy));
    const [lx, ly] = swivelled(...swivelled(x, y, joint, curl * by * end), root, lean * by * out);
    return [lx - wx * drawn * by * out, ly - wy * drawn * by * out];
  };
}

const aside = (bend: Bend, dx: number): Bend => (x, y) => {
  const [bx, by] = bend(x - dx, y);
  return [bx + dx, by];
};

/** Where a point of the painted hand goes: on whichever finger it is, with that finger. */
export function onHand(hand: Hand, tied: boolean): Bend {
  return aside((x, y) => {
    const [finger, off] = FINGERS.map(one => [one, Math.min(away(x, y, BONES[one].root, BONES[one].joint), away(x, y, BONES[one].joint, BONES[one].tip))] as const)
      .reduce((near, one) => (one[1] < near[1] ? one : near));
    return off < 22 ? bentIn(BONES[finger], hand[finger])(x, y) : [x, y];
  }, tied ? TIED_ASIDE : 0);
}

/** Bends the fingers of the arm already drawn on its own transparent layer. A hand that does not stir is left as it was painted. */
export function drawHand(ctx: CanvasRenderingContext2D, art: Sheet, tied: boolean, hand: Hand): void {
  if (FINGERS.every(finger => Math.abs(hand[finger]) < .004)) return;
  const arm = tied ? 'tied' : 'bitten', squares = layout.squares as Readonly<Record<string, readonly (readonly number[])[]>>;
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  place(ctx, art, HAND_PIECES[`${arm}_hole`]);
  // Each goes in under what is already there.
  ctx.globalCompositeOperation = 'destination-over';
  for (const finger of FINGERS) {
    const name = `${arm}_${finger}`;
    if (hand[finger] === 0) place(ctx, art, HAND_PIECES[name]);
    else drawBent(ctx, art, HAND_PIECES[name], squares[name]!, layout.cell, aside(bentIn(BONES[finger], hand[finger]), tied ? TIED_ASIDE : 0));
  }
  ctx.restore();
}
