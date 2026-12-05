import type { SirenSector } from '../core/data/waves';
import { ENTRIES, SPAWN_CELLS } from '../core/map';
import { calmMotion } from './lighting';
import { project, type View } from './projection';

export const SIREN_CUE_SECONDS = 1.65;

/** A forecast mark along the edge the siren diverts the pack toward. */
export function drawSirenApproach(ctx: CanvasRenderingContext2D, view: View, sector: SirenSector, age: number) {
  if (age < 0 || age >= SIREN_CUE_SECONDS) return;
  const cells = SPAWN_CELLS[sector];
  const spawn = cells[Math.floor(cells.length / 2)]!;
  const entry = ENTRIES[sector];
  const outside = project(view, spawn.x + .5, spawn.y + .5);
  const inside = project(view, entry.x + .5, entry.y + .5);
  const angle = Math.atan2(inside.y - outside.y, inside.x - outside.x);
  const still = calmMotion();
  const zoom = Math.max(.54, view.zoom);
  ctx.save();
  ctx.beginPath();
  ctx.rect(view.x, view.y, view.w, view.h);
  ctx.clip();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let i = 0; i < 3; i++) {
    const time = age - i * .15;
    if (!still && time < 0) continue;
    const along = .34 + (still ? .17 : Math.min(.30, time * .23)) + i * .105;
    const opacity = still ? .76 : Math.min(1, .34 + time * 5, (SIREN_CUE_SECONDS - age) * 2.4);
    ctx.save();
    ctx.translate(outside.x + (inside.x - outside.x) * along, outside.y + (inside.y - outside.y) * along);
    ctx.rotate(angle);
    ctx.scale(zoom, zoom);
    ctx.globalAlpha = opacity;
    ctx.beginPath();
    ctx.moveTo(-10, -13);
    ctx.quadraticCurveTo(0, -9, 7, 0);
    ctx.quadraticCurveTo(0, 9, -10, 13);
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#29261c';
    ctx.stroke();
    ctx.lineWidth = 2.3;
    ctx.strokeStyle = '#ffe0a2';
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}
