// One turn of the head between two pictures, the way a camera whips from one thing to another: the first runs off
// sideways, faster and faster, and the second comes to a stop from the same side. Both are smeared along their way, and
// go on mirrored past their own edge, so that nothing but picture is ever seen: neither a border nor what is behind it.

/** The smear is made at this scale. Nothing sharp is left of the picture by then. */
const SCALE = 0.5;
/** Copies are never further apart than this, in smeared pixels, up to `most` of them. */
const SPACING = { pixels: 4, most: 28 } as const;
const FRAME_SECONDS = 1 / 60;

/** How far the picture is off its place on the way out (negative) or on the way in, for a turn `done` from 0 to 1. */
export const whipOut = (done: number, width: number): number => -(Math.min(1, Math.max(0, done)) ** 2) * width;
export const whipIn = (done: number, width: number): number => (1 - Math.min(1, Math.max(0, done))) ** 2 * width;

/** What the picture covers while the shutter is open, for a turn of `seconds` on each side of the cut. */
export const streakOf = (offset: number, width: number, seconds: number): number =>
  2 * Math.sqrt(Math.abs(offset) * width) / seconds * FRAME_SECONDS;

/** Where the copies of the picture go so that they cover the frame, the mirrored ones marked. */
export function tiles(offset: number, width: number): { x: number; mirrored: boolean }[] {
  const out = [];
  for (let i = Math.floor(-offset / width); offset + i * width < width; i++) out.push({ x: offset + i * width, mirrored: i % 2 !== 0 });
  return out;
}

let still: HTMLCanvasElement | undefined;
let smear: HTMLCanvasElement | undefined;

function sized(canvas: HTMLCanvasElement | undefined, w: number, h: number): HTMLCanvasElement {
  const target = canvas ?? document.createElement('canvas');
  if (target.width !== w || target.height !== h) {
    target.width = w;
    target.height = h;
  }
  return target;
}

interface Area { readonly x: number; readonly y: number; readonly w: number; readonly h: number }

/** What is painted inside `area`, `offset` aside and smeared over `streak`, both in the units of the scene. */
function smeared(ctx: CanvasRenderingContext2D, area: Area, unit: number, offset: number, streak: number): HTMLCanvasElement | null {
  const w = Math.round(area.w * SCALE), h = Math.round(area.h * SCALE);
  still = sized(still, w, h);
  smear = sized(smear, w, h);
  const from = still.getContext('2d'), to = smear.getContext('2d');
  if (!from || !to) return null;
  from.globalCompositeOperation = 'copy';
  from.drawImage(ctx.canvas, area.x * unit, area.y * unit, area.w * unit, area.h * unit, 0, 0, w, h);

  const wide = streak * SCALE;
  const copies = Math.min(SPACING.most, Math.ceil(wide / SPACING.pixels) + 1);
  for (let copy = 0; copy < copies; copy++) {
    // Each one weighs as much as all those under it together have so far: the result is their plain average.
    to.globalAlpha = 1 / (copy + 1);
    const at = offset * SCALE + (copies === 1 ? 0 : wide * (copy / (copies - 1) - 0.5));
    for (const { x, mirrored } of tiles(at, w)) {
      if (mirrored) to.setTransform(-1, 0, 0, 1, x + w, 0);
      else to.setTransform(1, 0, 0, 1, x, 0);
      to.drawImage(still, 0, 0);
    }
  }
  to.setTransform(1, 0, 0, 1, 0, 0);
  return smear;
}

/**
 * Moves what has been painted so far on the whole canvas, `width` by `height` in the units of the scene. `seconds` is one
 * side of the turn.
 */
export function drawWhip(ctx: CanvasRenderingContext2D, width: number, height: number, offset: number, seconds: number): void {
  if (Math.abs(offset) < 1) return;
  const unit = ctx.canvas.width / width;
  const moved = smeared(ctx, { x: 0, y: 0, w: width, h: height }, unit, offset, streakOf(offset, width, seconds));
  if (!moved) return;
  ctx.save();
  // Whatever shakes the picture has shaken it already.
  ctx.setTransform(unit, 0, 0, ctx.canvas.height / height, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(moved, 0, 0, width, height);
  ctx.restore();
}

/** A streak this long hides the sharp picture under it altogether, in the units of the scene. */
const BLIND = 24;

/**
 * Smears in its place what has been painted so far inside `area`, for a picture that is already where it should be. The
 * shorter the streak, the more of the sharp picture is left: it blurs and clears again without a step.
 */
export function drawSmear(ctx: CanvasRenderingContext2D, area: Area, streak: number): void {
  if (streak < 1) return;
  const smudge = smeared(ctx, area, ctx.getTransform().a, 0, streak);
  if (!smudge) return;
  ctx.save();
  ctx.globalAlpha = Math.min(1, streak / BLIND);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(smudge, area.x, area.y, area.w, area.h);
  ctx.restore();
}
