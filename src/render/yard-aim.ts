import type { Cell } from '../core/types';
import { project, unproject, type Point, type View } from './projection';

export const AIM_HOLD_MS = 450;

/** The loupe moves one tile for a deliberate diagonal stroke, even when two
 * neighbouring stakes are less than five screen pixels apart. Screen-space
 * motion follows the camera, including the view from the other side. */
export function aimCell(view: View, origin: Cell, press: Point, finger: Point, pixelsPerUnit: number): Cell {
  const centre = project(view, origin.x + .5, origin.y + .5);
  const gain = Math.min(.5, view.zoom * pixelsPerUnit * 32 / 26);
  const p = unproject(view, centre.x + (finger.x - press.x) * gain, centre.y + (finger.y - press.y) * gain);
  return { x: Math.floor(p.gx), y: Math.floor(p.gy) };
}

/** Mark the same diamond in the yard and its close-up. The overview keeps
 * the outline legible even when a tile is smaller than the fingertip. */
export function drawAim(ctx: CanvasRenderingContext2D, view: View, cell: Cell, color: string, pixelsPerUnit: number) {
  const centre = project(view, cell.x + .5, cell.y + .5);
  const w = Math.max(32 * view.zoom, 8 / pixelsPerUnit);
  ctx.save();
  ctx.translate(centre.x, centre.y);
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(-w, 0);
  ctx.lineTo(0, -w / 2);
  ctx.lineTo(w, 0);
  ctx.lineTo(0, w / 2);
  ctx.closePath();
  ctx.strokeStyle = '#211209';
  ctx.lineWidth = 3.8 / pixelsPerUnit;
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.65 / pixelsPerUnit;
  ctx.stroke();
  ctx.restore();
}
