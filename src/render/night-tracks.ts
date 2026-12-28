import { wagonCondition } from '../core/wagon-condition';
import { HOUSE_MAX_HP } from '../core/data/devices';
import { MOON_NIGHT, packTrail, wreckSector } from '../core/epics';
import { GRID_H, GRID_W } from '../core/map';
import { trackCell, type NightTrack } from '../core/night-tracks';
import { refugeWear } from '../core/refuge';
import { stoveOnPorch } from '../core/stove';
import { pinnedInvoice } from '../core/mechanic-invoice';
import { whistleInGrass } from '../core/chief-whistle';
import { drawMopedTarget } from './moped';
import type { GameState, SectorId } from '../core/types';
import { drawMobStride } from './infected';
import { applyDayGrade } from './lighting';
import { project, type Rot, type View } from './projection';
import { dayDeviceVisual, drawWorld, prepareWorld, type WorldFrame } from './world';

/** Inspection and the tracing paper use the same yard, with all the night's damage. */
export function dawnYard(state: GameState, deviceId?: number): WorldFrame {
  const { yard } = state;
  const wire = state.lastNight?.rattle;
  return {
    time: 0, night: false, daylightProgress: 0,
    laundrySheet: state.day + 1 === MOON_NIGHT,
    mopedWreck: wreckSector(state),
    porchStove: stoveOnPorch(state),
    pinnedInvoice: pinnedInvoice(state)?.sector,
    fallenWhistle: whistleInGrass(state),
    packTrail: packTrail(state),
    carPresent: true,
    wagon: wagonCondition(state),
    ...(wire ? { rattle: { sector: wire.sector, struckAt: null, height: wire.height, fate: wire.fate } }
      : { tinStake: { struckAt: null } }),
    wear: refugeWear(state),
    houseHpRatio: yard.houseHp / HOUSE_MAX_HP,
    barricades: yard.barricades, decals: yard.decals, enemies: [], particles: [],
    devices: yard.devices.map(d => dayDeviceVisual(d, d.id === deviceId)),
  };
}

export const printView = (rot: Rot): View => ({
  rot, zoom: .84, cx: GRID_W / 2, cy: GRID_H / 2, x: 0, y: 0, w: 1280, h: 720,
});

export function printYard(ctx: CanvasRenderingContext2D, view: View, state: GameState) {
  prepareWorld(view);
  drawWorld(ctx, view, dawnYard(state));
  applyDayGrade(ctx, view, 0);
  ctx.fillStyle = '#1e12093d';
  ctx.fillRect(0, 0, view.w, view.h);
}

/** A diagram of cell crossings, not a reconstruction of the combat clock. */
export function printTrack(ctx: CanvasRenderingContext2D, view: View, track: NightTrack, step: number, ride?: SectorId) {
  const points = track.cells.map(index => {
    const { x, y } = trackCell(index);
    return project(view, x + .5, y + .5);
  });
  const i = Math.floor(step);
  const a = points[i]!, b = points[i + 1] ?? a;
  const x = a.x + (b.x - a.x) * (step - i), y = a.y + (b.y - a.y) * (step - i);
  ctx.clearRect(0, 0, view.w, view.h);
  if (ride) drawMopedTarget(ctx, view, ride, true, false);
  ctx.save();
  ctx.lineJoin = ctx.lineCap = 'round';
  ctx.beginPath();
  for (const p of points) ctx.lineTo(p.x, p.y);
  ctx.lineWidth = 16;
  ctx.strokeStyle = '#211608df';
  ctx.stroke();
  ctx.lineWidth = 7;
  ctx.setLineDash([6, 12]);
  ctx.strokeStyle = '#efdfc3';
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.beginPath();
  for (let j = 0; j <= i; j++) ctx.lineTo(points[j]!.x, points[j]!.y);
  ctx.lineTo(x, y);
  ctx.strokeStyle = '#ffd25b';
  ctx.stroke();
  const pin = (px: number, py: number, color: string) => {
    ctx.beginPath();
    ctx.arc(px, py, 15, 0, Math.PI * 2);
    ctx.lineWidth = 7;
    ctx.strokeStyle = '#221208';
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.fill();
  };
  pin(points[0]!.x, points[0]!.y, '#ffefc1');
  const end = points.at(-1)!;
  pin(end.x, end.y, track.finish === 'inside' ? '#fe6046' : '#ffc966');
  ctx.translate(x, y);
  ctx.strokeStyle = '#fff6db';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(0, 0, 24, 0, Math.PI * 2);
  ctx.stroke();
  // At the top hedge, keep the figure on the paper.
  ctx.translate(0, y < 112 ? 104 : -12);
  const direction = b.x - (points[i - 1] ?? a).x;
  if (direction < 0) ctx.scale(-1, 1);
  ctx.shadowColor = '#150909';
  ctx.shadowBlur = 10;
  drawMobStride(ctx, track.type, step % 1, 88);
  ctx.restore();
}
