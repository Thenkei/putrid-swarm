import type { Enemy } from '../core/night';
import type { Facing } from '../core/types';
import { sprite } from '../engine/assets';
import { clamp01, hash2, smoothstep } from './noise';
import { project, TH, TW, type View } from './projection';
import { groundTerrainAt } from './terrainfield';

const NET_FLIGHT = 0.30;
const NET_WRAP_END = 0.38;
const NET_RELEASE = 0.32;

type Tethered = Pick<Enemy, 'x' | 'y' | 'netCatch' | 'nettedFor'>;

/** The airborne mesh and the rope on the victim overlap briefly as it closes. */
export function netFlightAt(enemy: Tethered, time: number) {
  const source = enemy.netCatch;
  if (!source || enemy.nettedFor <= 0) return null;
  const phase = (time - source.at) / NET_FLIGHT;
  if (phase < 0 || phase >= 1) return null;
  const travel = smoothstep(0, 1, phase);
  return {
    x: source.x + (enemy.x - source.x) * travel,
    y: source.y + (enemy.y - source.y) * travel,
    dx: enemy.x - source.x,
    dy: enemy.y - source.y,
    lift: 21 + 5 * travel + 83 * phase * (1 - phase),
    spread: smoothstep(0.06, 0.75, phase),
    alpha: smoothstep(0, 0.12, phase) * (1 - smoothstep(0.73, 1, phase)),
  };
}

export function netWrapAt(enemy: Tethered, time: number, reduced: boolean): number {
  if (enemy.nettedFor <= 0) return 0;
  if (reduced) return 1;
  const settle = enemy.netCatch ? smoothstep(NET_FLIGHT * 0.57, NET_WRAP_END, time - enemy.netCatch.at) : 1;
  return settle * smoothstep(0, NET_RELEASE, enemy.nettedFor);
}

export function drawNetFlight(ctx: CanvasRenderingContext2D, view: View, flight: NonNullable<ReturnType<typeof netFlightAt>>): void {
  const p = project(view, flight.x, flight.y);
  const end = project(view, flight.x + flight.dx, flight.y + flight.dy);
  const z = view.zoom;
  const width = 8 + 24 * flight.spread;
  const height = 6 + 11 * flight.spread;
  const direction = end.x < p.x ? -1 : 1;
  ctx.save();
  ctx.translate(p.x, p.y - flight.lift * z);
  ctx.scale(z, z);
  ctx.rotate(Math.atan2((end.y - p.y) * direction, Math.abs(end.x - p.x)) * .42);
  ctx.scale(direction, 1);
  ctx.globalAlpha *= flight.alpha;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let i = 0; i <= 4; i++) {
    const across = i / 2 - 1;
    const bow = (1 - across ** 2) * 5;
    const edge = width * (.72 + .28 * (1 - across ** 2));
    // Both families of cords sag between the knots. The weighted hem bends into the throw.
    ctx.moveTo(-edge - 4, across * height * .62);
    ctx.quadraticCurveTo(-3, across * height - 7, edge, across * height * .84);
    ctx.moveTo(across * width * .72 - 4, -height * .62 - bow * .6);
    ctx.quadraticCurveTo(across * width + 2, bow - 4, across * width * .72, height * .84 + bow);
  }
  ctx.strokeStyle = '#473520';
  ctx.lineWidth = 2.8;
  ctx.stroke();
  ctx.strokeStyle = '#c9ab73';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.fillStyle = '#dfc48b';
  for (const knot of [-1, 0, 1]) ctx.fillRect(Math.round(knot * width * .72), Math.round(height * .84 + (1 - knot ** 2) * 5), 3, 3);
  ctx.restore();
}

/**
 * The horn sounds in blasts: one every `period` seconds of its active time, each a blare and a
 * shorter echo `echo` seconds later. The ground rings and the kick of the bell share this clock.
 */
export const HORN_BLAST = { period: 1.72, echo: .19 } as const;

/** 0..1: how hard the bell is being driven `age` seconds into the horn's active time. */
export function hornDrive(age: number): number {
  if (age < 0) return 0;
  const since = age % HORN_BLAST.period;
  const blare = Math.exp(-since * 9);
  const echo = since >= HORN_BLAST.echo ? .62 * Math.exp(-(since - HORN_BLAST.echo) * 11) : 0;
  return Math.min(1, blare + echo);
}

/** Horn waves describe the signal's reach on the ground, even through a camera cut. */
export function drawHornWaves(ctx: CanvasRenderingContext2D, view: View, x: number, y: number,
  radius: number, age: number, duration: number, reduced: boolean): void {
  if (age < 0 || age >= duration) return;
  const p = project(view, x, y);
  const z = view.zoom;
  const extent = Math.SQRT2 * TW / 2 * z * radius;
  const ratio = TH / TW;
  const phase = age % HORN_BLAST.period;
  ctx.save();
  for (const delay of reduced ? [0] : [0, HORN_BLAST.echo]) {
    const t = reduced ? 1 : (phase - delay) / 1.20;
    if (t <= 0 || t > 1) continue;
    const r = extent * (reduced ? 1 : .13 + .87 * (1 - (1 - t) ** 1.37));
    const opacity = (reduced ? .37 : (1 - t) ** .68 * (delay ? .48 : .76)) * (1 - smoothstep(duration - .4, duration, age));
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, r, r * ratio, 0, 0, 2 * Math.PI);
    ctx.strokeStyle = `rgba(37, 29, 21, ${opacity * .67})`;
    ctx.lineWidth = 4 * z;
    ctx.stroke();
    ctx.strokeStyle = `rgba(251, 197, 108, ${opacity})`;
    ctx.lineWidth = 1.65 * z;
    if (reduced) ctx.setLineDash([6 * z, 5 * z]);
    ctx.stroke();
  }
  ctx.restore();
}

interface Grit {
  readonly x: number;
  readonly y: number;
  readonly age: number;
  readonly life: number;
  readonly facing?: Facing;
  readonly rig?: 'spikes' | 'barrier';
}

/** Moving timber scatters grit from its hinge. Rising stakes lift material along their rack. */
export function drawTrapGrit(ctx: CanvasRenderingContext2D, view: View, grit: Grit, reduced: boolean): void {
  const { x, y, age, life } = grit;
  const t = clamp01(age / life);
  const z = view.zoom;
  const facing = grit.facing === 1;
  const plank = grit.rig === 'barrier';
  const seed = Math.floor(x * 37 + y * 101) + (plank ? 77 : 0);
  const surface = groundTerrainAt(x, y);
  const pale = surface === 'gravel' ? '#c2b9a2' : surface === 'grass' ? '#bcb374' : '#cbb48e';
  const dark = surface === 'gravel' ? '#8e8b79' : surface === 'grass' ? '#807849' : '#967957';
  const dust = sprite('fx_dust');
  const root = project(view, x, y);
  ctx.save();
  ctx.translate(root.x, root.y);
  ctx.scale(z, z);
  if (dust) {
    const along = plank ? .42 : .26;
    for (const side of [-1, 1]) {
      const span = (along + (reduced ? 0 : .18 * t)) * side;
      const p = project(view, x + (facing ? 0 : span), y + (facing ? span : 0));
      const width = reduced ? 24 : 16 + 28 * Math.sqrt(t);
      const height = plank ? .35 * width : .51 * width;
      ctx.globalAlpha = (1 - t) ** 1.7 * (reduced ? .31 : .67) * smoothstep(0, .10, t);
      ctx.drawImage(dust.img, (p.x - root.x) / z - width / 2, (p.y - root.y) / z - height, width, height);
    }
  }
  if (!reduced) for (let i = 0; i < 7; i++) {
    const spread = hash2(i, seed, 16);
    const along = (i / 6 - .5) * (plank ? 1.10 : .74);
    const side = i % 2 === 0 ? 1 : -1;
    const across = side * (.10 + t * (.30 + .16 * spread));
    const p = project(view, x + (facing ? across : along), y + (facing ? along : across));
    const lift = (plank ? 11 : 22) * (.49 + .51 * spread) * 4 * t * (1 - t);
    ctx.save();
    ctx.translate((p.x - root.x) / z, (p.y - root.y) / z - lift);
    ctx.rotate((view.rot ? Math.PI : 0) + side * (.45 + t * 1.3));
    ctx.globalAlpha = smoothstep(0, .10, t) * (1 - smoothstep(.72, 1, t));
    ctx.fillStyle = i % 2 === 0 ? pale : dark;
    ctx.beginPath();
    ctx.moveTo(-2, .5);
    ctx.lineTo(1.4, -1.6);
    ctx.lineTo(3.2, .4);
    ctx.lineTo(0, 1.5);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}
