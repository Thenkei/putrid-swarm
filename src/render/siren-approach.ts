import type { Cell, SectorId } from '../core/types';
import { ENTRIES, SPAWN_CELLS } from '../core/map';
import { calmMotion } from './lighting';
import { project, type View } from './projection';

export const SIREN_CUE_SECONDS = 1.65;

/** Highlight the hedge picked from a report or the siren's call. */
export function drawSirenApproach(ctx: CanvasRenderingContext2D, view: View, sector: SectorId, age: number,
  routes?: readonly Cell[][]) {
  if (age < 0 || age >= SIREN_CUE_SECONDS) return;
  const cells = SPAWN_CELLS[sector];
  const spawn = cells[Math.floor(cells.length / 2)]!;
  // A scout can report a flanking pack. Keep the cue on its actual approach, even as the lane bends.
  const trail = routes?.find(r => r[0]?.x === spawn.x && r[0]?.y === spawn.y);
  if (routes && !trail) return;
  const entry = ENTRIES[sector];
  const outside = project(view, spawn.x + .5, spawn.y + .5);
  const inside = project(view, entry.x + .5, entry.y + .5);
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
    let along = .34 + (still ? .17 : Math.min(.30, time * .23)) + i * .105;
    let a = outside, b = inside;
    if (trail) {
      const travel = .55 + (still ? .9 : time * 1.25) + i * .95;
      const j = Math.floor(travel);
      const from = trail[j], to = trail[j + 1];
      if (!from || !to) continue;
      a = project(view, from.x + .5, from.y + .5);
      b = project(view, to.x + .5, to.y + .5);
      along = travel - j;
    }
    const opacity = still ? .76 : Math.min(1, .34 + time * 5, (SIREN_CUE_SECONDS - age) * 2.4);
    ctx.save();
    ctx.translate(a.x + (b.x - a.x) * along, a.y + (b.y - a.y) * along);
    ctx.rotate(Math.atan2(b.y - a.y, b.x - a.x));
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
