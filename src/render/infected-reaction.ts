import type { Enemy } from '../core/night';
import type { EnemyTypeId } from '../core/types';
import type { Fallen } from './infected';
import { hash2, smoothstep } from './noise';
import type { Rot } from './projection';

export function commonWalker(type: EnemyTypeId) {
  return type === 'shambler' || type === 'runner' || type === 'brute';
}

/** A nearby fall draws the head first. Then the shoulders turn away to
 * make room. Use the visible body clock, including the delay on a log hit.
 * The feet keep following the real route. A pile-up can't add unbounded lean. */
export function startle(e: Enemy, fallen: readonly Fallen[], rot: Rot, mirrored: boolean) {
  if (!commonWalker(e.type) || e.action !== 'walk' || e.hitFlash > 0 || e.stunnedFor > 0 || e.nettedFor > 0 ||
      e.crawlDepth > 0 || e.lureDevice !== null || e.shielded || e.lit || (e.burst && e.burst.stage !== 'ready')) return;
  let turn = 0, sway = 0, dip = 0;
  for (const body of fallen) {
    if (body.id === e.id || body.threshold || body.age <= 0 || body.age >= .96) continue;
    const dx = body.x - e.x, dy = body.y - e.y;
    const d2 = dx * dx + dy * dy;
    if (d2 >= 5.76) continue;
    const d = Math.sqrt(d2);
    const age = body.age - .042 - .076 * d - .065 * hash2(e.id, body.id, 23);
    if (age <= 0 || age > .66) continue;
    const strength = (1 - smoothstep(.44, 2.4, d)) * (e.type === 'brute' ? .56 : 1);
    const across = (dx - dy) / (.38 + d);
    const look = smoothstep(0, .09, age) * (1 - smoothstep(.17, .39, age));
    const duck = smoothstep(.055, .21, age) * (1 - smoothstep(.24, .58, age));
    const recover = smoothstep(.34, .50, age) * (1 - smoothstep(.50, .66, age));
    turn += strength * across * look;
    sway += strength * across * (duck - .24 * recover);
    dip = Math.max(dip, strength * duck);
  }
  if (!turn && !sway && !dip) return;
  const side = Boolean(rot) === mirrored ? 1 : -1;
  return { head: .39 * side * Math.tanh(turn), shoulder: -.33 * side * Math.tanh(sway), dip: .17 * dip };
}

/** The knees take the weight after the initial blow. Rebound runs out
 * on the last recoil cel, before walking or pressing can resume. */
export function buckle(type: EnemyTypeId, t: number) {
  const heavy = type === 'brute';
  const load = smoothstep(.18, .54, t) * (1 - smoothstep(.54, .92, t));
  const rise = smoothstep(.59, .79, t) * (1 - smoothstep(.79, 1, t));
  return {
    lean: (heavy ? .093 : .14) * (load - .34 * rise),
    compression: (heavy ? .096 : .124) * (load - .18 * rise),
  };
}

/** A brief fan of earth at ground contact. One draw pass per camera
 * samples the same trajectories. No particles are spawned on redraw. */
export function landingGrit(ctx: CanvasRenderingContext2D, id: number, x: number, y: number, h: number, age: number) {
  if (age <= 0 || age >= .30) return;
  ctx.save();
  const opacity = ctx.globalAlpha;
  for (let i = 0; i < 9; i++) {
    const flight = .14 + hash2(id, i, 70) * .16;
    if (age >= flight) continue;
    const t = age / flight;
    const side = i % 2 ? 1 : -1;
    const dx = side * h * (.09 + (.13 + .25 * hash2(id, i, 71)) * t);
    const dy = h * (.04 * (hash2(id, i, 72) - .5) - 4 * t * (1 - t) * (.034 + .09 * hash2(id, i, 73)));
    const size = h * (.009 + .013 * hash2(id, i, 74));
    ctx.fillStyle = i % 3 ? '#c09760' : '#f6d29a';
    ctx.globalAlpha = opacity * .77 * (1 - smoothstep(.42, 1, t));
    ctx.fillRect(x + dx, y + dy, size, size * .71);
  }
  ctx.restore();
}
