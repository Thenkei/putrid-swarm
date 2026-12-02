import type { Sprite } from '../engine/assets';
import { smoothstep } from '../core/math';
import guitarPaint from '../assets/finale-guitar-underpaint.webp';

// Coordinates on the two rider paintings at 500 px wide. The picking hand is the surviving right hand.
const TWO_HANDS = [
  [174,131], [181,124], [189,125], [196,130], [202,133], [216,137], [226,137], [234,139], [242,142],
  [246,146], [246,154], [240,161], [234,164], [222,161], [213,155], [205,152], [188,147], [178,144],
] as const;
const ONE_HAND = [
  [165,141], [172,133], [179,132], [189,137], [200,142], [213,146], [224,146], [232,149], [238,151],
  [241,155], [240,165], [235,170], [227,173], [216,169], [207,164], [199,159], [184,156], [168,150],
] as const;

interface RiderLayers {
  body: HTMLCanvasElement;
  arm: HTMLCanvasElement;
  x: number;
  y: number;
}
const layers = new WeakMap<HTMLImageElement, RiderLayers>();
let underpaint: HTMLImageElement | undefined;

export function prepareStrummingRider() {
  if (underpaint) return;
  underpaint = new Image();
  underpaint.src = guitarPaint;
}

function riderLayers(rider: Sprite, oneArm: boolean, paint: HTMLImageElement): RiderLayers {
  const cached = layers.get(rider.img);
  if (cached) return cached;
  const scale = rider.w / 500;
  const body = document.createElement('canvas');
  body.width = rider.w; body.height = rider.h;
  const ctx = body.getContext('2d')!;
  ctx.drawImage(rider.img, 0, 0);
  const x = Math.floor(154 * scale), y = Math.floor(117 * scale);
  const arm = document.createElement('canvas');
  arm.width = Math.ceil(99 * scale); arm.height = Math.ceil(63 * scale);
  const limb = arm.getContext('2d')!;
  const shape = new Path2D();
  for (const [i, [sourceX, sourceY]] of (oneArm ? ONE_HAND : TWO_HANDS).entries()) {
    const px = sourceX * scale - x, py = sourceY * scale - y;
    if (i === 0) shape.moveTo(px, py); else shape.lineTo(px, py);
  }
  shape.closePath(); limb.clip(shape); limb.drawImage(body, -x, -y);
  // Reveal the paint beneath the cutout, leaving the rest of the original rider intact.
  ctx.save(); ctx.translate(x, y); ctx.clip(shape);
  const half = paint.naturalHeight / 2;
  ctx.drawImage(paint, 0, oneArm ? half : 0, paint.naturalWidth, half,
    145 * scale - x, 98 * scale - y, 142 * scale, 94 * scale);
  ctx.restore();
  const result = { body, arm, x, y };
  layers.set(rider.img, result);
  return result;
}

/** Lift the pick, cross the strings and recover. The elbow stays sewn into its own sleeve. */
export function drawStrummingRider(ctx: CanvasRenderingContext2D, rider: Sprite, oneArm: boolean,
  w: number, h: number, age: number, strength: number, still: boolean) {
  if (age >= .34 || !underpaint?.complete || !underpaint.naturalWidth) {
    ctx.drawImage(rider.img, -w / 2, -h, w, h); return;
  }
  const { body, arm, x, y } = riderLayers(rider, oneArm, underpaint);
  const angle = still ? (age < .14 ? .14 : 0) : strength * (
    -.32 * (1 - smoothstep(.032, .095, age)) + .58 * smoothstep(.032, .11, age) * (1 - smoothstep(.15, .34, age)));
  const pivotX = (oneArm ? 169 : 178) * rider.w / 500;
  const pivotY = (oneArm ? 142 : 134) * rider.w / 500;
  ctx.save(); ctx.translate(-w / 2, -h); ctx.scale(w / rider.w, h / rider.h);
  ctx.drawImage(body, 0, 0);
  ctx.translate(pivotX, pivotY); ctx.rotate(angle); ctx.drawImage(arm, x - pivotX, y - pivotY);
  ctx.restore();
}
