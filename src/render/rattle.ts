import { ENTRIES, LANES } from '../core/map';
import { TIN_STAKE } from '../core/rattle';
import type { SectorId, WireFate, WireHeight } from '../core/types';
import { sprite } from '../engine/assets';
import { calmMotion } from './lighting';
import { smoothstep } from './noise';
import { depthOf, project, type View } from './projection';
import { castShadow } from './shadows';

export interface RattleVisual {
  readonly sector: SectorId;
  /** When the tins last moved, on the frame's clock. Null while nothing has touched the wire. */
  readonly struckAt: number | null;
  /** Ankle or knee height. Knee when left out. */
  readonly height?: WireHeight;
  /** How the wire stands: up, taken along (a stake down, the wire in the hedge), or in the grass. Up when left out. */
  readonly fate?: WireFate;
}

export function rattlePoint(sector: SectorId) {
  const edge = LANES[sector][0]!;
  const door = ENTRIES[sector];
  const inward = { x: Math.sign(door.x - edge.x), y: Math.sign(door.y - edge.y) };
  return { x: edge.x + 0.5 + inward.x * 1.7, y: edge.y + 0.5 + inward.y * 1.7, inward };
}

/** How long a crossing shakes the wire before it is taut again. */
const RING_SECONDS = 1.3;
const SETTLE_SECONDS = 2.1;

/**
 * A taut wire drops under the pull and rings out with the tins still tied to it, then draws taut again for the next
 * one: it rings at every crossing. `down` is the wire that will not ring again (taken along, or in the grass): it
 * drops the same way and stays where it fell. Without motion the pull is a held pose, then the same end state.
 */
export function rattleMotion(age: number, still: boolean, down = false) {
  if (age < 0) return { slack: 0, angle: 0, width: 1 };
  if (age >= (down ? RING_SECONDS : SETTLE_SECONDS)) return down ? { slack: 6, angle: .22, width: 1 } : { slack: 0, angle: 0, width: 1 };
  if (still) return { slack: 6, angle: .22, width: 1 };
  const back = down ? 1 : 1 - smoothstep(RING_SECONDS, SETTLE_SECONDS, age);
  const drop = smoothstep(0, .26, age) * back;
  const ringing = 1 - smoothstep(.10, RING_SECONDS, age);
  const wire = Math.sin(age * 20) * smoothstep(0, .09, age) * Math.exp(-3.2 * age);
  const sway = Math.sin(age * 24) * Math.exp(-2.2 * age) * ringing;
  return { slack: Math.max(0, 6 * drop + 3.4 * wire * ringing), angle: .22 * drop + .71 * sway,
    width: 1 - .16 * sway ** 2 };
}

/** How far up each stake the wire is tied: the winding painted a third of the way down, or a hand above the grass. */
const TIE = { knee: 0.66, low: 0.17 } as const;

/** The tins on a wire across a hedge, on two short stakes where they can be inspected from the yard. */
export function drawRattle(ctx: CanvasRenderingContext2D, view: View, rattle: RattleVisual, time: number): void {
  const stake = sprite('rattle_stake'), tins = sprite('rattle_tins');
  if (!stake || !tins) return;
  const point = rattlePoint(rattle.sector);
  const { inward } = point;
  const root = project(view, point.x, point.y);
  const neighbour = project(view, point.x - inward.y * 0.92, point.y + inward.x * 0.92);
  const z = view.zoom;
  const fate = rattle.fate ?? 'held';
  const down = fate !== 'held';
  const age = rattle.struckAt === null ? (down ? Infinity : -1) : time - rattle.struckAt;
  const { slack, angle, width } = rattleMotion(age, calmMotion(), down);
  // How far the wire has come down: all the way once it has settled in the grass.
  const fallen = down ? Math.min(1, slack / 6) : 0;
  ctx.save();
  ctx.translate(root.x, root.y);
  ctx.scale(z, z);
  const x = (neighbour.x - root.x) / z;
  const y = (neighbour.y - root.y) / z;
  const side = view.rot === 0 ? 1 : -1;
  const tall = 39, short = 30;
  castShadow(ctx, 'rattle_stake', 0, 0, tall, false, 0.25);
  const aspect = stake.w / stake.h;
  ctx.drawImage(stake.img, -tall * aspect / 2, -tall, tall * aspect, tall);
  // Taken along, the second stake lies where it was pulled over; otherwise it stands.
  const lying = fate === 'torn' ? fallen : 0;
  if (lying > 0) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(side * lying * 1.34);
    ctx.drawImage(stake.img, -short * aspect / 2, -short, short * aspect, short);
    ctx.restore();
  } else {
    castShadow(ctx, 'rattle_stake', x, y, short, false, 0.25);
    ctx.drawImage(stake.img, x - short * aspect / 2, y - short, short * aspect, short);
  }
  // Both ends of the wire meet the stakes at the height it was tied; down, they are in the grass with it.
  const tie = TIE[rattle.height ?? 'knee'] * (1 - fallen);
  const startY = -tall * tie, endY = y - short * tie;
  const controlY = Math.min((startY + endY) / 2 + 3 + slack * (1 - fallen), Math.max(0, y) + 1.5);
  ctx.beginPath();
  ctx.moveTo(0, startY);
  ctx.quadraticCurveTo(x * 0.5, controlY, x, endY);
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#4a3830';
  ctx.stroke();
  ctx.lineWidth = 0.85;
  ctx.strokeStyle = '#c5ae8c';
  ctx.stroke();
  // The tie is fixed partway along the wire, including after the wire goes slack.
  const t = 0.43, s = 1 - t;
  ctx.translate(x * t, s * s * startY + 2 * s * t * controlY + t * t * endY);
  // In the grass the tins lie on their side.
  ctx.rotate(side * (angle + fallen * 1.05));
  ctx.scale(width, 1);
  const tinHeight = 19, tinWidth = tinHeight * tins.w / tins.h;
  // The eye of the hanging loop sits slightly right of centre in the painting.
  ctx.drawImage(tins.img, -tinWidth * 0.56, -tinHeight * 0.045, tinWidth, tinHeight);
  ctx.restore();
}

// ───────────────────────────── The stake by the wagon ─────────────────────────────

/** The tins on their stake at the edge of the gravel: when a hand last set them going, and whether they stir by themselves. */
export interface TinStakeVisual {
  readonly struckAt: number | null;
  /** They call for a hand (core/rattle.ts tinsCall): a small swing now and then, or a rim of light without motion. */
  readonly calling?: boolean;
}

const STAKE_HEIGHT = 34, TINS_HEIGHT = 25, TINS_HANG = 29;

/**
 * Hugo's reversing radar, where it stands all week and where night 6 strikes it: one stake, the two tins hung from
 * it. `age` is the seconds since they were last struck (2 or more is at rest). The yard by day and by night and the
 * full-moon scene (render/moon-yard.ts) all draw this.
 */
export function drawTinStake(ctx: CanvasRenderingContext2D, view: View, age: number, calling = false): void {
  const tins = sprite('rattle_tins'), stake = sprite('rattle_stake');
  if (!tins) return;
  const p = project(view, TIN_STAKE.x, TIN_STAKE.y);
  const z = view.zoom, h = TINS_HEIGHT * z, w = h * tins.w / tins.h;
  const calm = calmMotion();
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.fillStyle = '#21140c9c';
  ctx.shadowColor = '#1c100aba';
  ctx.shadowBlur = 5 * z;
  ctx.beginPath();
  ctx.ellipse(0, 0, 6 * z, 2.4 * z, 0, 0, 2 * Math.PI);
  ctx.fill();
  ctx.shadowColor = 'transparent';
  if (stake) {
    const postH = STAKE_HEIGHT * z, postW = postH * stake.w / stake.h;
    ctx.drawImage(stake.img, -postW * .55, -postH, postW, postH);
  }
  ctx.translate(0, -TINS_HANG * z);
  if (calling && calm) {
    // No swing to catch the eye: the same pale rim as a plaque of the house that calls.
    ctx.strokeStyle = '#ffe9b0cc';
    ctx.lineWidth = 2 * z;
    ctx.beginPath();
    ctx.ellipse(0, h * .5, w * .62, h * .6, 0, 0, 2 * Math.PI);
    ctx.stroke();
  }
  ctx.rotate(age < 1 && !calm ? Math.sin(age * 23) * (1 - age) * .48 : 0);
  ctx.drawImage(tins.img, -w * .56, -h * .045, w, h);
  ctx.restore();
}

/** In front of the cell it stands on, as the full-moon scene always drew it. */
export const tinStakeDepth = (view: View): number => depthOf(view.rot, TIN_STAKE.x, TIN_STAKE.y) + .55;

/** The screen rectangle the stake and its tins fill, for the pointer and for the control laid over them. */
export function tinStakeRect(view: View): { x: number; y: number; width: number; height: number } {
  const p = project(view, TIN_STAKE.x, TIN_STAKE.y);
  const z = view.zoom;
  return { x: p.x - 11 * z, y: p.y - (STAKE_HEIGHT + 2) * z, width: 24 * z, height: (STAKE_HEIGHT + 6) * z };
}

export function hitsTinStake(view: View, x: number, y: number, visible?: (depth: number) => boolean): boolean {
  const rect = tinStakeRect(view);
  return x >= rect.x && x <= rect.x + rect.width && y >= rect.y && y <= rect.y + rect.height && (visible?.(tinStakeDepth(view)) ?? true);
}
