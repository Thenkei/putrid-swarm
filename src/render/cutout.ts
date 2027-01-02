// A painting taken apart so that it can move (tools/cutouts.py). The painting itself is never changed: a patch of what
// was behind a piece lies over it, and the piece over the patch. Drawn where it was, a piece is the painting again.

/** Where a piece is in its sheet, where its corner lies on the painting it was cut from, and how many times finer than it. */
export type Piece = readonly [sx: number, sy: number, w: number, h: number, left: number, top: number, fine?: number];
export type Pieces = Readonly<Record<string, Piece>>;
/** A point of the painting: where something is hinged, rooted or hung. */
export type Pivot = readonly [x: number, y: number];
/** What a piece is drawn from: a sprite of the manifest, or a picture that its page imports by itself. */
export interface Sheet { readonly img: CanvasImageSource }

export const DEGREE = Math.PI / 180;

/** Draws a piece where it was on its painting, `dx`, `dy` of its pixels away: whoever calls has set the scale. */
export function place(ctx: CanvasRenderingContext2D, art: Sheet, piece: Piece | undefined, dx = 0, dy = 0): void {
  if (!piece) return;
  const [sx, sy, w, h, left, top, fine = 1] = piece;
  ctx.drawImage(art.img, sx, sy, w, h, left + dx, top + dy, w / fine, h / fine);
}

/** The same, turned about a point of the painting: clockwise, in radians. */
export function hinged(ctx: CanvasRenderingContext2D, art: Sheet, piece: Piece | undefined, [x, y]: Pivot, turn: number, dx = 0, dy = 0): void {
  if (!piece) return;
  ctx.save();
  ctx.translate(x + dx, y + dy);
  ctx.rotate(turn);
  ctx.translate(-x, -y);
  place(ctx, art, piece);
  ctx.restore();
}
