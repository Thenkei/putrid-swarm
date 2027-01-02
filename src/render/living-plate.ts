// A painting that has air in it: what grows leans with the wind of the yard, what burns wavers, mist slides. The pieces
// are cut out of the painting (tools/cutouts.py) and laid back over it. Deep grass needs nothing behind it: a tuft is
// cut so that it fades out short of its root, and turned over the painted one, which reads as the grass behind.

import { place, hinged, type Piece, type Pivot, type Sheet } from './cutout';
import { waver } from './lighting';
import { hash2 } from './noise';
import { windAt } from './wind';

/** Pixels of a painting to a cell of the yard: a gust takes four or five seconds from one side of it to the other. */
const CELL = 110;

export interface Stem {
  readonly piece: Piece;
  /** Where it holds: the foot of a tuft, the collar of a bough, the stalk of an apple. */
  readonly root: Pivot;
  /** Radians it is turned at the height of a gust: to the right for what stands, and less than 0 for what hangs. */
  readonly lean: number;
  /** Seconds it is behind the wind: what is long and loose comes after what is stiff. */
  readonly late?: number;
}

/** The wind where a stem holds: about -.1 to 1, and 0 for somebody who asked for less motion. */
export const windOn = (root: Pivot, time: number, late = 0): number =>
  windAt(time - late, root[0] / CELL, root[1] / CELL, hash2(Math.round(root[0]), Math.round(root[1]), 3), 0);

export function drawStems(ctx: CanvasRenderingContext2D, art: Sheet, stems: readonly Stem[], time: number, strength = 1): void {
  for (const { piece, root, lean, late } of stems) hinged(ctx, art, piece, root, windOn(root, time, late) * lean * strength);
}

/** What a flame lights, laid over the painting as light: between `low` and `high` of itself, and in the middle when motion is reduced. */
export function drawGlow(ctx: CanvasRenderingContext2D, art: Sheet, piece: Piece, time: number, seed: number, low: number, high: number, calm = false): void {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha *= low + (high - low) * (calm ? .5 : waver(time, seed));
  place(ctx, art, piece);
  ctx.restore();
}

/** A bank of mist on the move: the same piece twice, one coming in while the other goes, `across` and `up` pixels in `seconds`. */
export function drawMist(ctx: CanvasRenderingContext2D, art: Sheet, piece: Piece, time: number, across: number, up: number, seconds: number): void {
  for (const half of [0, .5]) {
    const at = time / seconds + half - Math.floor(time / seconds + half);
    ctx.save();
    ctx.globalAlpha *= 1 - Math.abs(2 * at - 1);
    place(ctx, art, piece, (at - .5) * across, (.5 - at) * up);
    ctx.restore();
  }
}
