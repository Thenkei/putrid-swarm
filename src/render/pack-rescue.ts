import { smoothstep } from '../core/math';
import { lightPool, patrolCel } from './epic-night-light';
import { cub, wolf } from './moon-pack';

// Hold the family together for the notebook photograph before anyone turns for the oak.
export const REUNION_AT = 3.25;
export const PACK_GONE_AT = 5.7;

export interface ForestWalker { x: number; y: number; height: number }
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Feet describe a bound from one planted pose to the next. The shadow stays on the path. */
function parent(ctx: CanvasRenderingContext2D, x: number, y: number, scale: number, face: number,
  pose: number, lift: number, compression: number, t: number) {
  lightPool(ctx, x, y, (24 - lift * .3) * scale, 4 * scale, '#12171886');
  ctx.save();
  ctx.translate(x, y - lift * scale);
  ctx.scale(1 + .10 * compression, 1 - .22 * compression);
  wolf(ctx, 0, 0, scale, face, t, pose);
  ctx.restore();
}

/** The family passes behind the right-hand lip of the painted arch. */
function behindOak(ctx: CanvasRenderingContext2D) {
  ctx.beginPath();
  ctx.moveTo(0, 0); ctx.lineTo(765, 0); ctx.lineTo(755, 159);
  ctx.quadraticCurveTo(790, 211, 744, 249); ctx.lineTo(775, 290);
  ctx.lineTo(900, 325); ctx.lineTo(900, 420); ctx.lineTo(0, 420); ctx.closePath();
  ctx.clip();
}

export function drawPackRescue(ctx: CanvasRenderingContext2D, elapsed: number, walkers: readonly ForestWalker[],
  pupStart: number, still: boolean, portrait: boolean, background: () => void) {
  // Four held illustrations tell the same story when movement is reduced.
  const t = still ? (elapsed < .75 ? .3 : elapsed < 2.2 ? 1.24 : elapsed < 4.65 ? REUNION_AT : PACK_GONE_AT) : elapsed;
  const contact = walkers[0]!.x - 14;
  const up = smoothstep(.44, 1.15, t);
  const second = smoothstep(1.38, 2.05, t);
  const gather = smoothstep(2.05, 2.92, t);
  const exit = smoothstep(3.65, 5.55, t);
  const chargeX = mix(mix(mix(25, contact, up), contact + 100, second), 653, gather);
  ctx.save();
  if (portrait) {
    // Cut in after the impact; the wide shot establishes where the threat came from.
    const close = smoothstep(1.65, 2.55, t);
    const zoom = 1 + .72 * close;
    ctx.translate(705 - 128 * close, 232); ctx.scale(zoom, zoom); ctx.translate(-705, -232);
  }
  background();
  for (const [i, walker] of walkers.entries()) {
    const flight = smoothstep(1.24 + i * .12, 3.1 + i * .2, t);
    const stumble = i === 0 ? Math.sin(Math.PI * smoothstep(1.08, 1.7, t)) : 0;
    if (flight === 1) continue;
    const x = walker.x + 23 * stumble - (walker.x + 85) * flight;
    const y = walker.y - (24 + i * 18) * flight;
    ctx.save(); ctx.translate(x, y);
    lightPool(ctx, 0, 0, 18, 4, '#16191888');
    ctx.rotate(.72 * stumble);
    const stride = still || flight === 0 ? null : Math.hypot((walker.x + 85) * flight, y - walker.y);
    patrolCel(ctx, 0, 0, walker.height, t < 1.1 + i * .12 ? 1 : -1, stride);
    ctx.restore();
  }
  if (t < PACK_GONE_AT) {
    ctx.save();
    if (t > 3.65) behindOak(ctx);
    const guard = smoothstep(1.8, 2.85, t);
    const leadExit = smoothstep(3.65, 5.12, t);
    const cubExit = smoothstep(3.85, 5.36, t);
    const hop = (p: number) => Math.sin(Math.PI * p);
    const retreatPose = (p: number) => Math.sin(p * 6 * Math.PI) > .3 ? 2 : 1;
    // The parent at the hollow turns back and lowers its nose until the cub catches up.
    parent(ctx, mix(mix(782, 712, guard), 820, leadExit), mix(244, 215, leadExit),
      .55 - .23 * leadExit, leadExit > 0 ? 1 : -1, leadExit > 0 ? retreatPose(leadExit) : guard > .15 ? 1 : 2,
      7 * Math.abs(Math.sin(leadExit * Math.PI * 3)), .38 * guard * (1 - leadExit), t);
    const meetCub = smoothstep(1.18, 2.92, t);
    const pupX = mix(mix(pupStart, 694, meetCub), 814, cubExit);
    const pupY = mix(mix(261 + (687 - pupStart) / 56 * 12, 246, meetCub), 222, cubExit);
    ctx.save(); ctx.translate(pupX, pupY); ctx.scale(.76 - .35 * cubExit, .76 - .35 * cubExit); ctx.translate(0, -338);
    cub(ctx, 0, 1, still ? 0 : t, (meetCub > 0 && meetCub < 1) || cubExit > 0);
    ctx.restore();
    const lift = 24 * hop(up) + 15 * hop(second) + 8 * hop(gather) + 8 * Math.abs(Math.sin(exit * Math.PI * 4));
    const load = Math.sin(Math.PI * smoothstep(0, .52, t)) + .75 * Math.sin(Math.PI * smoothstep(1.08, 1.46, t));
    const braced = t < .44 || (t > 1.1 && t < 1.41) || t >= 2.85;
    const pose = exit > 0 ? retreatPose(exit) : braced ? 1 : 2;
    parent(ctx, mix(chargeX, 825, exit), mix(mix(mix(284, walkers[0]!.y, up), 254, gather), 224, exit),
      .92 - .15 * gather - .43 * exit, 1, pose, lift, load, t);
    ctx.restore();
  }
  ctx.restore();
}
