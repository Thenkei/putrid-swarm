import type { SectorId } from '../core/types';
import { HOUSE_CENTER } from '../core/map';
import { DOOR_OPENINGS, THRESHOLDS, VISIBLE_DOORS } from '../house-layout';
import { depthOf, project, type Rot, type View } from './projection';
import { houseOffset } from './registration';
import { windAt } from './wind';

// A sound barricade takes the nail in the upper crosspiece. At a breached
// opening a surviving jamb still holds it; never hang a sheet in mid-air.
export function invoiceNail(view: View, sector: SectorId, breached: boolean) {
  const door = DOOR_OPENINGS[sector];
  const across = breached ? .02 : .38;
  const offset = houseOffset(view.rot, door.x + across * door.w, door.y + door.rise * across + door.h * .34);
  const base = project(view, HOUSE_CENTER.x, HOUSE_CENTER.y);
  return { x: base.x + offset.dx * view.zoom, y: base.y - offset.lift * view.zoom };
}

export function hitsInvoice(view: View, sector: SectorId, breached: boolean, x: number, y: number, time = 0, visible?: (depth: number) => boolean) {
  if (!VISIBLE_DOORS[view.rot].includes(sector)) return false;
  const nail = invoiceNail(view, sector, breached);
  const dx = (x - nail.x) / view.zoom, dy = (y - nail.y) / view.zoom;
  const slope = DOOR_OPENINGS[sector].rise / DOOR_OPENINGS[sector].w + .08;
  const py = (dy - slope * dx) / (1 + .06 * slope), px = dx + .06 * py;
  const { points } = invoiceShape(sector, view.rot, time);
  return points.every(([sx, sy], i) => {
    const [ex, ey] = points[(i + 1) % points.length]!;
    const dx = ex - sx, dy = ey - sy;
    return dx * (py - sy) - dy * (px - sx) >= -.5 * Math.hypot(dx, dy);
  })
    && (visible?.(depthOf(view.rot, HOUSE_CENTER.x, HOUSE_CENTER.y) + 1.3) ?? true);
}

/** Wind catches the corners while the upper edge and nail stay on the boards. */
function invoiceShape(sector: SectorId, rot: Rot, time: number) {
  const door = THRESHOLDS[sector];
  const wind = windAt(time, door.gx, door.gy, .46, rot);
  const curl = .6 + 1.8 * wind;
  const lift = 1.8 * Math.abs(wind);
  const points = [[-6.5, -2], [7, -2], [7 + curl, 12 - lift], [4 + wind, 15 - lift], [-6 + wind, 14 - lift * .45]] as const;
  return { points, curl, lift };
}

export function drawPinnedInvoice(ctx: CanvasRenderingContext2D, view: View, sector: SectorId, breached: boolean, time: number) {
  const nail = invoiceNail(view, sector, breached);
  const slope = DOOR_OPENINGS[sector].rise / DOOR_OPENINGS[sector].w;
  const { points, curl, lift } = invoiceShape(sector, view.rot, time);
  ctx.save();
  ctx.translate(nail.x, nail.y);
  ctx.scale(view.zoom, view.zoom);
  ctx.transform(1, slope + .08, -.06, 1, 0, 0);
  const paper = () => {
    ctx.beginPath();
    ctx.moveTo(...points[0]);
    for (const [x, y] of points.slice(1)) ctx.lineTo(x, y);
    ctx.closePath();
    ctx.fill();
  };
  ctx.save(); ctx.translate(1.2 + curl * .55, 1.5 + lift * .45); ctx.fillStyle = '#2d241ad4'; paper(); ctx.restore();
  const stock = ctx.createLinearGradient(0, -2, 1, 15);
  stock.addColorStop(0, '#b0824c');
  stock.addColorStop(.56, '#f4d396');
  stock.addColorStop(1, '#ca9f68');
  ctx.fillStyle = stock;
  paper();
  ctx.strokeStyle = '#633719';
  ctx.lineWidth = .55;
  ctx.stroke();
  ctx.fillStyle = '#856148'; ctx.fillRect(-4, 2, 7, 1.6);
  ctx.fillStyle = '#aa8254'; ctx.fillRect(-4, 6, 8.5, .8); ctx.fillRect(-4, 8.5, 6, .8);
  ctx.fillStyle = '#bc9564'; ctx.beginPath(); ctx.moveTo(...points[3]); ctx.lineTo(4.5 + curl * .3, 11.5 - lift); ctx.lineTo(...points[2]); ctx.fill();
  ctx.fillStyle = '#493a2d'; ctx.fillRect(-.9, -.8, 1.8, 1.8);
  ctx.restore();
}
