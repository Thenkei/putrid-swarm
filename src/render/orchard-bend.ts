// Painted things of the orchard that bend instead of turning in one piece: the rabbit's back, its ears, the fingers of a hand.

import { DEGREE, type Piece, type Pivot, type Sheet } from './cutout';

/** Where a point of something painted goes when it is bent. */
export type Bend = (x: number, y: number) => Pivot;

/** Turned about a point by an angle of its own, drawn out by `long`. */
export function swivelled(x: number, y: number, [px, py]: Pivot, degrees: number, long = 1): Pivot {
  const cos = Math.cos(degrees * DEGREE);
  const sin = Math.sin(degrees * DEGREE);
  return [px + ((x - px) * cos - (y - py) * sin) * long, py + ((x - px) * sin + (y - py) * cos) * long];
}

/** Draws a piece square by square, each `size` pixels wide and laid between the four places its corners have gone to. `squares` has
 *  the first and the last of each row that hold any paint. */
export function drawBent(ctx: CanvasRenderingContext2D, art: Sheet, piece: Piece | undefined, squares: readonly (readonly number[])[], size: number, bend: Bend): void {
  if (!piece) return;
  const [sx, sy, w, h, left, top] = piece;
  squares.forEach(([first = 0, last = -1], row) => {
    const y = row * size;
    const tall = Math.min(size, h - y);
    for (let column = first; column <= last; column++) {
      const x = column * size;
      const wide = Math.min(size, w - x);
      const [ax, ay] = bend(left + x, top + y);
      const [bx, by] = bend(left + x + wide, top + y);
      const [cx, cy] = bend(left + x, top + y + tall);
      const [dx, dy] = bend(left + x + wide, top + y + tall);
      // One pixel more to the right and below: the next square covers it with the same paint, and no seam shows.
      const overWide = Math.min(wide + 1, w - x);
      const overTall = Math.min(tall + 1, h - y);
      ctx.save();
      const [ux, uy] = [(bx - ax + dx - cx) / 2 / wide, (by - ay + dy - cy) / 2 / wide];
      const [vx, vy] = [(cx - ax + dx - bx) / 2 / tall, (cy - ay + dy - by) / 2 / tall];
      ctx.transform(ux, uy, vx, vy, (ax + bx + cx + dx) / 4 - (ux * wide + vx * tall) / 2, (ay + by + cy + dy) / 4 - (uy * wide + vy * tall) / 2);
      ctx.drawImage(art.img, sx + x, sy + y, overWide, overTall, 0, 0, overWide, overTall);
      ctx.restore();
    }
  });
}
