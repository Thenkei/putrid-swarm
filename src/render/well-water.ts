import { clamp01, smoothstep } from './noise';
import type { Rot } from './projection';

export const WELL_CLINK_AT = .9;
export const FROG_SPLASH_AT = 1.34;
export const FROG_RETURNS_AT = 3.2;
export const FROG_LANDS_AT = FROG_RETURNS_AT + .38;
export const WELL_WATER = [[.455, .668], [.50, .665]] as const;

// Trace the waterline in each painting and leave a gap through which the rope stays visible.
// Seen from behind, the near upright and the front arc of coping stand in front of the water: `opening` is
// what they leave of the shaft, along the same edges as the cover `rearWellFrog` cuts its frog with
// (the upright's side at x = 160.5, the coping from 52,195 round to it).
const basins: readonly { width: number; height: number; rope: readonly [number, number]; path: string; opening?: string }[] = [
  { width: 174, height: 230, rope: [81, 86], path: 'M36 151 Q56 141 85 143 Q118 144 129 152 Q116 160 85 161 Q55 161 36 151Z' },
  { width: 238, height: 320, rope: [117, 123], path: 'M51 211 Q71 198 116 198 Q155 195 179 208 Q159 224 116 224 Q73 225 51 211Z',
    opening: 'M0 0H160.5V219.4Q155.2 221 149 222Q119 230 94 222Q62 215 52 195H0Z' },
];
const waterClips: Partial<Record<Rot, Path2D>> = {};
const openings: Partial<Record<Rot, Path2D>> = {};
const ropeClips: Partial<Record<Rot, Path2D>> = {};

type WellWave = { readonly age: number; readonly radius: number; readonly strength: number; readonly size: number };

/** Timed impacts drive both the edge of the wave and the reflected bands behind it. */
export function wellWaves(washerAge: number, frogAge: number, still: boolean): WellWave[] {
  const impulses = [
    [washerAge - WELL_CLINK_AT, .68, .21, .71],
    [frogAge - FROG_SPLASH_AT, .94, .33, .92],
    [frogAge - FROG_RETURNS_AT, .58, .22, .58],
  ] as const;
  return impulses.flatMap(([age, life, size, weight]) => {
    if (age < 0 || age >= life) return [];
    const progress = age / life;
    return [{ age, size, radius: still ? size * .63 : .016 + size * (1 - (1 - progress) ** 1.6),
      strength: weight * (still ? .56 : 1) * (1 - smoothstep(.05, 1, progress)) }];
  });
}

export function drawWellWater(ctx: CanvasRenderingContext2D, w: number, h: number, rot: Rot, clock: number,
  washerAge: number, frogAge: number, still: boolean) {
  const basin = basins[rot]!;
  const clip = waterClips[rot] ??= new Path2D(basin.path);
  const opening = basin.opening ? openings[rot] ??= new Path2D(basin.opening) : undefined;
  const [left, right] = basin.rope;
  const withoutRope = ropeClips[rot] ??= new Path2D(`M0 0H${left}V${basin.height}H0Z M${right} 0H${basin.width}V${basin.height}H${right}Z`);
  const [u, v] = WELL_WATER[rot];
  const cx = basin.width * u, cy = basin.height * v;
  const waves = wellWaves(washerAge, frogAge, still);
  ctx.save();
  ctx.scale(w / basin.width, h / basin.height);
  ctx.clip(withoutRope);
  ctx.save();
  ctx.clip(clip);
  if (opening) ctx.clip(opening);
  const water = ctx.createLinearGradient(0, cy - 14, 0, cy + 14);
  water.addColorStop(0, '#11171cd6');
  water.addColorStop(.58, '#283d4297');
  water.addColorStop(1, '#283936b8');
  ctx.fillStyle = water;
  ctx.fillRect(0, cy - 18, basin.width, 36);

  // The roof opening is reflected in several thin bands. A wave moves the bands it crosses.
  for (let row = 0; row < 7; row++) {
    const y = cy - 8 + row * 2.7;
    const distance = Math.abs(y - cy) * 3.2 / basin.width;
    let bend = still ? 0 : .8 * Math.sin(clock * .83 + row * .96);
    if (!still) for (const wave of waves) {
      const local = distance - wave.radius;
      bend += 8.4 * wave.strength * Math.sin(local * 42) * (1 - smoothstep(0, .13, Math.abs(local)));
    }
    const bright = row === 1 || row === 4;
    ctx.fillStyle = bright ? '#b6c4a15d' : '#73918b4d';
    const left = cx - (29 + 10 * Math.sin(row * .91)) + bend;
    ctx.fillRect(left, Math.round(y), 16 + row * 3, bright ? 2 : 1);
    ctx.fillRect(left + 32 + row * 1.2, Math.round(y), 7 + row * 1.7, 1);
  }
  for (const wave of waves) {
    for (let i = 0; i < 2; i++) {
      const radius = basin.width * (wave.radius - i * .047);
      if (radius <= 0) continue;
      ctx.strokeStyle = `rgba(196,220,192,${wave.strength * (i ? .52 : .81)})`;
      ctx.lineWidth = i ? 1 : 1.6;
      ctx.beginPath();
      ctx.ellipse(cx, cy, radius, 1 + .21 * radius, 0, i * 1.32, (1.72 + i * .12) * Math.PI);
      ctx.stroke();
    }
  }
  ctx.restore();

  if (!still) for (const wave of waves) {
    const t = wave.age / .36;
    if (t >= 1) continue;
    ctx.fillStyle = `rgba(197,218,191,${wave.strength * (1 - t)})`;
    for (let i = -2; i <= 2; i++) {
      const lift = (36 + 21 * wave.size - Math.abs(i) * 7) * wave.size * 3.1;
      const spread = (rot === 0 ? 1 : -1) * (i * 13 + (i % 2 ? 3 : 0)) * t;
      ctx.fillRect(cx + spread, cy - lift * 4 * t * (1 - t), Math.abs(i) < 2 ? 2.7 : 1.85, 3.2);
    }
  }
  ctx.restore();
}

/** The washer reaches the painted waterline at the same instant as its sound and first ripple. */
export function drawWellWasher(ctx: CanvasRenderingContext2D, w: number, h: number, rot: Rot, age: number, still: boolean) {
  if (age < 0 || age >= WELL_CLINK_AT) return;
  const t = clamp01(age / WELL_CLINK_AT);
  if (still && t < .57) return;
  const [u, v] = WELL_WATER[rot];
  const depth = still ? .86 : t;
  const side = rot === 0 ? -1 : 1;
  const x = w * (u + side * .72 * (1 - depth) ** 1.55);
  const y = h * (v - .24 * 4 * depth * (1 - depth));
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(still ? 0 : side * (depth * 5.2));
  ctx.scale(1, still ? .72 : .34 + .66 * Math.abs(Math.cos(depth * 13)));
  ctx.beginPath(); ctx.arc(0, 0, 3.05, 0, Math.PI * 2);
  ctx.lineWidth = 3; ctx.strokeStyle = '#382a1e'; ctx.stroke();
  ctx.lineWidth = 1.55; ctx.strokeStyle = '#efdab0'; ctx.stroke();
  ctx.restore();
}
