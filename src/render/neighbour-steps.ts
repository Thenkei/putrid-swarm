// Whoever walks in the yard is painted standing, once. Their legs are cut out of that picture and swung from the hip, one
// after the other: a foot on the ground stays where it is while the body goes over it. At this size a knee is not seen.

import { smoothstep } from '../core/math';
import type { Sprite } from '../engine/assets';

type Pen = CanvasRenderingContext2D;
type Spot = readonly [x: number, y: number];

interface Leg {
  /** Where it joins the body, and where its foot is on the ground: pixels of the picture. */
  readonly hip: Spot;
  readonly foot: Spot;
  readonly outline: readonly Spot[];
}
/** A picture taken apart: the body over its two legs, the one painted behind first. */
export interface Cut { readonly body: readonly Spot[]; readonly legs: readonly [Leg, Leg] }

/** Someone on their way, painted looking to the right. */
export interface Stepping {
  /** Steps made so far. The leg painted behind makes the first. */
  readonly steps: number;
  /** 0 to 1: from how they stand in the picture to a full step. */
  readonly stride: number;
  /** Half a step, as a part of their height. */
  readonly reach: number;
  /** Pixels down the screen for each pixel ahead: they walk on the ground of the yard, not along the edge of a page. */
  readonly slope: number;
}

const CAMPER_GAP: readonly Spot[] = [[73, 143], [70, 165], [67, 190], [65, 215], [64, 256]];
const MECHANIC_GAP: readonly Spot[] = [[93, 168], [88, 185], [80, 205], [72, 235], [66, 262], [62, 320]];
export const CUTS: Readonly<Record<'camper' | 'mechanic', Cut>> = {
  camper: {
    body: [[0, 0], [120, 0], [120, 140], [100, 141], [73, 147], [44, 142], [0, 140]],
    legs: [
      { hip: [58, 140], foot: [45, 250], outline: [[40, 132], [76, 132], ...CAMPER_GAP, [24, 256], [24, 200]] },
      { hip: [87, 140], foot: [85, 236], outline: [[104, 132], [70, 132], ...CAMPER_GAP.slice(0, 4), [64, 246], [112, 246]] },
    ],
  },
  mechanic: {
    // His rag hangs from the belt, over the thigh.
    body: [[0, 0], [155, 0], [155, 165], [127, 166], [93, 172], [54, 167], [54, 188], [44, 196], [36, 213], [18, 200], [0, 160]],
    legs: [
      { hip: [70, 162], foot: [30, 313], outline: [[53, 152], [97, 152], ...MECHANIC_GAP, [0, 320], [0, 225], [22, 213], [36, 208], [44, 196], [53, 186]] },
      { hip: [110, 162], foot: [112, 301], outline: [[130, 152], [88, 152], ...MECHANIC_GAP.slice(0, 5), [66, 320], [148, 320], [146, 285], [128, 240]] },
    ],
  },
};

/** How high the foot that goes ahead is lifted, and the body over the one it stands on, as parts of their height. */
const RAISED = .036, RISES = .012;
/** Seen from the side the hips are one behind the other: how far they close up from the way they were painted. */
const IN_LINE = .55;

/** Where a foot is, from -1 behind to 1 ahead, `u` steps after it left the ground: one step in the air, the next one planted. */
export const reached = (u: number): number => u < 1 ? 2 * smoothstep(0, 1, u) - 1 : 3 - 2 * u;

/** Both feet, where the picture has them and where they are now, in its pixels. */
export function feet({ legs }: Cut, height: number, { steps, stride, reach, slope }: Stepping): readonly [Spot, Spot] {
  const middle = (legs[0].hip[0] + legs[1].hip[0]) / 2;
  return legs.map(({ hip, foot }, i) => {
    const u = (steps + i) % 2;
    const under = hip[0] + (middle - hip[0]) * IN_LINE;
    const ahead = stride * (under + reached(u) * reach * height - foot[0]);
    return [foot[0] + ahead, foot[1] + slope * ahead - (u < 1 ? stride * RAISED * height * Math.sin(Math.PI * u) : 0)];
  }) as unknown as readonly [Spot, Spot];
}

function cutOut(c: Pen, art: Sprite, outline: readonly Spot[]): void {
  c.beginPath();
  for (const [x, y] of outline) c.lineTo(x, y);
  c.closePath();
  c.clip();
  c.drawImage(art.img, 0, 0, art.w, art.h);
}

/** The picture with its top left corner at the origin, a step further on. */
export function drawStepping(c: Pen, art: Sprite, cut: Cut, stepping: Stepping): void {
  const rises = stepping.stride * RISES * art.h * Math.sin(Math.PI * (stepping.steps % 1));
  const now = feet(cut, art.h, stepping);
  // The far leg first, then the near one, then the body over both.
  for (const i of [1, 0] as const) {
    const { hip, foot, outline } = cut.legs[i], [x, y] = now[i], tall = foot[1] - hip[1];
    c.save();
    c.translate(hip[0], hip[1] - rises);
    c.transform(1, 0, (x - foot[0]) / tall, (y - hip[1] + rises) / tall, 0, 0);
    c.translate(-hip[0], -hip[1]);
    cutOut(c, art, outline);
    c.restore();
  }
  c.save();
  c.translate(0, -rises);
  cutOut(c, art, cut.body);
  c.restore();
}
