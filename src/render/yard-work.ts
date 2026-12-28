import { clamp01, hash2, smoothstep } from './noise';

export interface RepairWork {
  /** Health before the work, in points. */
  readonly from: number;
  age: number;
}

export interface DoorWork extends RepairWork {
  readonly fromLevel: 0 | 1;
}

export interface DeviceWork extends RepairWork {
  readonly wasBroken: boolean;
}

export const BUILD_CONTACT = .14;
export const BUILD_SEAT = .43;
export const BUILD_BOUNCE = .16;
export const BUILD_SETTLED = .87;
export const WORK_CONTACT = .16;
export const WORK_SECONDS = 1.05;
export const DISMANTLE_SECONDS = .43;
export const workDone = (age: number, reduced: boolean): boolean => reduced || age >= WORK_CONTACT;

/** A brief gain segment at the site; the HUD can report the committed value immediately. */
export function showRepairGain(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number,
  from: number, to: number, age: number, reduced: boolean, metal = false): void {
  const progress = reduced ? 1 : smoothstep(WORK_CONTACT, .39, age);
  const start = clamp01(from);
  const gain = Math.max(0, clamp01(to) - start) * progress;
  if (gain <= 0) return;
  ctx.save();
  ctx.globalAlpha *= reduced ? 1 : 1 - smoothstep(.57, WORK_SECONDS, age);
  ctx.fillStyle = metal ? '#ffdd83' : '#dbebad';
  ctx.fillRect(x + width * start, y, width * gain, height);
  ctx.restore();
}

/** Small material fragments come off the point where a fastener or tool makes contact. */
export function drawWorkChips(ctx: CanvasRenderingContext2D, x: number, y: number, zoom: number, age: number,
  material: 'wood' | 'metal' | 'stone', seed: number): void {
  const t = age - WORK_CONTACT;
  if (t < 0 || t >= .49) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(zoom, zoom);
  for (let i = 0; i < 7; i++) {
    const time = t - i * .013;
    if (time < 0) continue;
    const vx = (hash2(i, 0, seed) - .5) * 112;
    const vy = 20 + hash2(i, 1, seed) * 62;
    const size = 1.5 + hash2(i, 2, seed) * 2.4;
    ctx.save();
    ctx.globalAlpha *= 1 - smoothstep(.04, .40, time);
    ctx.translate(vx * time, -vy * time + 176 * time * time);
    ctx.rotate((i - 3) * time * 2.7);
    ctx.fillStyle = material === 'metal' ? '#ffe8aa' : material === 'stone' ? '#dbc8ae' : '#e8b682';
    ctx.fillRect(-size * .5, -size * .28, material === 'metal' ? size * 1.8 : size, size * .57);
    ctx.restore();
  }
  ctx.restore();
}
