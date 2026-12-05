import type { LetterCarrier } from '../core/night';
import { THRESHOLDS } from '../house-layout';
import { smoothstep } from './noise';
import { project, type View } from './projection';

const LETTER_LAND_SECONDS = .36;
export const LETTER_DELIVERY_SECONDS = .74;

export interface LetterTransfer {
  readonly at: number;
  readonly stage: 'delivered' | 'missed';
  readonly from: LetterCarrier;
}

export function registeredGrip(front: boolean, offer: number) {
  const lean = smoothstep(.83, 1, offer);
  const side = front ? 1 : -1;
  return {
    x: side * ((front ? .37 : .19) + .085 + .07 * lean),
    y: (front ? -.48 : -.53) + .059 + .09 * lean,
    angle: side * .15 * lean,
  };
}

export function registeredLean(offer: number): number {
  return .045 * smoothstep(.85, .94, offer);
}

/** The stamped envelope has the same face in the carrier's hand and on the doorstep. */
export function drawRegisteredEnvelope(ctx: CanvasRenderingContext2D, w: number, h: number, wet = false): void {
  ctx.fillStyle = wet ? '#b79861' : '#f1e0ad';
  ctx.strokeStyle = '#6f5438';
  ctx.lineWidth = w * .066;
  ctx.beginPath();
  ctx.rect(-w / 2, -h / 2, w, h);
  ctx.fill();
  ctx.stroke();
  ctx.lineWidth = w * .044;
  ctx.beginPath();
  ctx.moveTo(-w * .48, -h * .44);
  ctx.lineTo(0, h * .14);
  ctx.lineTo(w * .47, -h * .44);
  ctx.stroke();
  ctx.fillStyle = wet ? '#8c5a40' : '#ac5441';
  ctx.fillRect(w * .20, -h * .34, w * .17, h * .28);
}

export interface LetterOrigin {
  readonly x: number;
  readonly y: number;
  readonly angle: number;
  readonly w: number;
  readonly h: number;
  readonly mirrored: boolean;
}

/** Land outside the boards first. The sloped sill then hides the part that passes beneath it. */
export function drawLetterTransfer(ctx: CanvasRenderingContext2D, view: View, origin: LetterOrigin,
  transfer: LetterTransfer, age: number, still: boolean): void {
  const missed = transfer.stage === 'missed';
  if (age < 0 || (!missed && age >= LETTER_DELIVERY_SECONDS)) return;
  const door = THRESHOLDS.portail;
  const sill = project(view, door.gx, door.gy);
  const from = transfer.from;
  const step = missed ? project(view, from.x - .10, from.y + .43) : project(view, door.gx + .02, door.gy + .44);
  const inside = project(view, door.gx + .02, door.gy - .38);
  const land = still ? 1 : smoothstep(0, LETTER_LAND_SECONDS, age);
  // Travel a little faster as the paper reaches the stone, then lose speed across it.
  const slide = missed ? 0 : still ? .45 : smoothstep(LETTER_LAND_SECONDS, LETTER_DELIVERY_SECONDS, age);
  const x = origin.x + (step.x - origin.x) * land + (inside.x - step.x) * slide;
  const y = origin.y + (step.y - origin.y) * land + (inside.y - step.y) * slide
    - 7 * view.zoom * Math.sin(Math.PI * land);
  const wet = missed && (still || age > LETTER_LAND_SECONDS + .17);
  const angle = origin.angle + ((missed ? -.34 : door.slope) - origin.angle) * land;

  ctx.save();
  if (!missed && land >= .99) {
    const span = door.width * view.zoom;
    const slope = span * door.slope;
    ctx.beginPath();
    ctx.moveTo(sill.x - span, sill.y - slope);
    ctx.lineTo(sill.x + span, sill.y + slope);
    ctx.lineTo(sill.x + span, sill.y + span * 2);
    ctx.lineTo(sill.x - span, sill.y + span * 2);
    ctx.closePath();
    ctx.clip();
  }
  ctx.translate(x, y);
  ctx.rotate(angle);
  if (origin.mirrored) ctx.scale(-1, 1);
  if (land > .74) {
    ctx.fillStyle = '#2921139c';
    ctx.fillRect(-origin.w / 2 + view.zoom, view.zoom, origin.w, origin.h * .37);
  }
  drawRegisteredEnvelope(ctx, origin.w, origin.h * (1 - .49 * land), wet);
  ctx.restore();
}
