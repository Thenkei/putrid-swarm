import { lightPool } from './epic-night-light';
import { calmMotion } from './lighting';
import { CUB_ALIVE, cubLives, drawCub, type CubLife } from './moon-reunion';
import { hash2, smoothstep } from './noise';
import { sprite } from '../engine/assets';

import cycles from './wolf-cycles.json';

// The parents' run, painted as eight keys, the eight frames between them and four more for each long stance, and
// their prowl, eight keys: tools/pack-run.py lays them in cels eight to a row, the lowest paw on the ground line, and
// draws flow in-betweens where a planted paw would otherwise jump. A sheet pixel is .6 of the units the older cels
// are drawn in, and `centre` is where the crouched cel has its trunk, which the trunk of every cel is laid on.
// wolf-cycles.json, written by the same bake, gives each cycle its `stride` (how far the body goes in one cycle
// with its paws planted) and the phase each cel `starts` at: a cel stands for as long as its planted paw takes to
// reach the next one's place, so the paw stays put on the ground however unevenly the painting spaced it.
const WOLF_CEL = { columns: 8, width: 320, height: 224, ground: 220, scale: .6, centre: -5.4 } as const;
export const WOLF_RUN = { ...WOLF_CEL, sheet: 'epic_wolf_run', ...cycles.run, frames: cycles.run.starts.length } as const;
export const WOLF_WALK = { ...WOLF_CEL, sheet: 'epic_wolf_walk', ...cycles.walk, frames: cycles.walk.starts.length } as const;
// From the prowl's first contact cel to each older pose: two drawings a row, one row a pose, taller cels so the
// stance that ends upright fits. Their trunk and scale are the cycles'.
export const WOLF_SETTLE = { ...WOLF_CEL, sheet: 'epic_wolf_settle', columns: 2, height: 288, ground: 284 } as const;
// The leap (tools/pack-run.py `leap`): seven painted drawings from the gather to the deepest landing, then the older
// crouched painting itself, all in that painting's geometry (a pack-sheet pixel is .3 units, the cel 128 pixels
// wider on each side), so a leap leaves off on exactly the picture the parent then holds.
export const WOLF_LEAP = { sheet: 'epic_wolf_leap', columns: 4, width: 640, height: 561, ground: 547, scale: .3, centre: -.4 } as const;
export type WolfGait = 'walk' | 'run';
const GAITS = { walk: WOLF_WALK, run: WOLF_RUN } as const;
/** Own sizes a second: a wolf breaks into its run above the first and drops back to its prowl below the second.
 * Between them both cycles are equally far from their natural pace (about 2 and 0.5 strides a second). */
export const WOLF_RUN_FROM = 230, WOLF_WALK_BELOW = 170;

/** Where a moving wolf is in its stride. A `settle` is a parent going from its prowl into one of the older poses
 * (`share` 0 is the prowl's contact cel, 1 the pose), or, played backwards, out of the pose into its prowl. */
export interface WolfStride {
  readonly gait: WolfGait;
  readonly phase: number;
  readonly settle?: { readonly pose: number; readonly share: number };
}

/** The cel of a cycle at a phase of its stride (in strides; only the fraction counts): the last one started. */
export function wolfCel(phase: number, starts: readonly number[] = WOLF_RUN.starts): number {
  const at = (phase % 1 + 1) % 1;
  let cel = 0;
  while (cel + 1 < starts.length && starts[cel + 1]! <= at) cel++;
  return cel;
}

/** Which of the wolves' painted sheets are there to draw from. */
export function wolfSheets(): { readonly walk: boolean; readonly run: boolean; readonly settle: boolean } {
  return { walk: !!sprite(WOLF_WALK.sheet), run: !!sprite(WOLF_RUN.sheet), settle: !!sprite(WOLF_SETTLE.sheet) };
}

/** Whether a gait is drawn from its painted cels: they are there and motion is not reduced. */
export function wolfMoves(gait: WolfGait): boolean {
  return !calmMotion() && sprite(GAITS[gait].sheet) !== undefined;
}

/**
 * The stride of a wolf `seconds` into a move, from `ground(s)`, the ground it has covered after s seconds, in
 * units of its own size. The move is walked through in sixtieths of a second: each stretch advances the phase by
 * its ground over the stride of the gait it is taken at, so the phase runs on without a jump when the gait changes,
 * and both cycles put the nearer paw down at phase 0. The gait follows the speed, with a margin so that it cannot
 * flicker. With one sheet missing the other is used throughout.
 */
export function wolfStride(ground: (seconds: number) => number, seconds: number,
  painted: { readonly walk: boolean; readonly run: boolean } = wolfSheets()): WolfStride {
  const only: WolfGait | undefined = !painted.walk ? 'run' : !painted.run ? 'walk' : undefined;
  const steps = Math.max(1, Math.ceil(seconds * 60)), dt = Math.max(0, seconds) / steps;
  let gait: WolfGait = only ?? 'walk', phase = 0, at = ground(0);
  for (let i = 1; i <= steps; i++) {
    const next = ground(i * dt), covered = Math.abs(next - at), speed = dt > 0 ? covered / dt : 0;
    if (!only) gait = speed > WOLF_RUN_FROM ? 'run' : speed < WOLF_WALK_BELOW ? 'walk' : gait;
    phase += covered / GAITS[gait].stride;
    at = next;
  }
  return { gait, phase };
}

/**
 * The cel of the leap `flight` of the way through the air (0 the spring, 1 the touch-down), or once down, `landed`
 * of the way through the landing: the deepest crouch, then the older crouched painting. Undefined once the landing
 * is over, when the parent stands in its older poses again.
 */
export function wolfLeapCel(flight: number, landed = 0): number | undefined {
  if (flight < 1) return flight < .06 ? 0 : flight < .2 ? 1 : flight < .45 ? 2 : flight < .66 ? 3 : flight < .88 ? 4 : 5;
  return landed < .5 ? 6 : landed < 1 ? 7 : undefined;
}

/** How long a parent takes to settle into a pose, or out of one, at the end or the start of a move. */
export const WOLF_SETTLE_SECONDS = .3;

/**
 * The stride of a move of `span` seconds over `ground` that starts from the older pose `ends.from` and ends in
 * `ends.to` (either may be left out). The first and the last WOLF_SETTLE_SECONDS (at most a fifth of the move each)
 * are the settle; between them the prowl starts on its contact cel and its phase is brought to end on one too:
 * by an offset when only the end is held, by stretching the stride to a whole number of cycles when both are, which
 * moves a planted paw by a fraction of a cycle over the whole move rather than at once. Without the settle sheet,
 * or the prowl, the move is a plain stride.
 */
export function heldStride(ground: (seconds: number) => number, span: number, seconds: number,
  ends: { readonly from?: number; readonly to?: number }, painted = wolfSheets()): WolfStride {
  if (!painted.settle || !painted.walk) return wolfStride(ground, seconds, painted);
  const window = Math.min(WOLF_SETTLE_SECONDS, span / 5);
  const head = ends.from === undefined ? 0 : window, tail = ends.to === undefined ? span : span - window;
  if (ends.from !== undefined && seconds < head) return { gait: 'walk', phase: 0, settle: { pose: ends.from, share: 1 - seconds / head } };
  if (ends.to !== undefined && seconds >= tail) return { gait: 'walk', phase: 0, settle: { pose: ends.to, share: Math.min(1, (seconds - tail) / window) } };
  const from = (s: number) => ground(head + s);
  const stride = wolfStride(from, seconds - head, painted);
  if (ends.to === undefined) return stride;
  const whole = wolfStride(from, tail - head, painted).phase;
  if (whole < 1e-6) return stride;
  if (ends.from === undefined) return { ...stride, phase: stride.phase + Math.ceil(whole) - whole };
  return { ...stride, phase: stride.phase * Math.max(1, Math.round(whole)) / whole };
}

function cel(ctx: CanvasRenderingContext2D, x: number, y: number, scale: number, facing: number,
  layout: { readonly columns: number; readonly width: number; readonly height: number; readonly ground: number; readonly scale: number; readonly centre: number },
  sheet: CanvasImageSource, index: number) {
  const { columns, width, height, ground, scale: unit, centre } = layout;
  ctx.save(); ctx.translate(x, y); ctx.scale(scale * facing, scale);
  ctx.drawImage(sheet, index % columns * width, Math.floor(index / columns) * height, width, height,
    centre - width * unit / 2, -ground * unit, width * unit, height * unit);
  ctx.restore();
}

/** How tall a standing wolf is drawn as it breathes, from its feet up. */
export const wolfBreath = (time: number): number => 1 + Math.sin(time * 1.8) * .009;

// Outlines stay in the cache between frames, including when the operator switches cameras.
let body: Path2D, head: Path2D;
/** A grown wolf, feet at (x, y). A `stride` (see wolfStride) puts a moving wolf on its prowl or its run; without
 * it, without those cels or with motion reduced, it stands in `pose`. */
export function wolf(ctx: CanvasRenderingContext2D, x: number, y: number, scale: number, facing: number, time: number, pose = 0, stride?: WolfStride, leap?: number) {
  const leaping = leap !== undefined && !calmMotion() ? sprite(WOLF_LEAP.sheet)?.img : undefined;
  if (leaping && leap !== undefined) return cel(ctx, x, y, scale, facing, WOLF_LEAP, leaping, leap);
  const settle = stride?.settle && !calmMotion() ? stride.settle : undefined;
  if (settle) {
    // A third on the prowl's contact cel, then the two drawings toward the pose; the pose itself once the move is over.
    const step = Math.min(2, Math.floor(settle.share * 3));
    const stops = step > 0 ? sprite(WOLF_SETTLE.sheet)?.img : undefined, walk = sprite(WOLF_WALK.sheet)?.img;
    if (stops) return cel(ctx, x, y, scale, facing, WOLF_SETTLE, stops, settle.pose * 2 + step - 1);
    if (step === 0 && walk) return cel(ctx, x, y, scale, facing, WOLF_WALK, walk, 0);
    pose = settle.pose;
  }
  const cycle = stride && !settle && !calmMotion() ? GAITS[stride.gait] : undefined;
  const cels = cycle ? sprite(cycle.sheet)?.img : undefined;
  if (cycle && cels && stride) return cel(ctx, x, y, scale, facing, cycle, cels, wolfCel(stride.phase, cycle.starts));
  const sheet = sprite('epic_pack_art')?.img;
  if (sheet) {
    // The feet line up at y=491 in each painted cel. A small breath stays anchored there.
    ctx.save(); ctx.translate(x, y); ctx.scale(scale * facing, scale * wolfBreath(time));
    ctx.drawImage(sheet, pose * 384, 0, 384, 505, -58, -147.3, 115.2, 151.5);
    ctx.restore();
    return;
  }
  body ??= new Path2D('M-22 -91 Q-13 -117 4 -113 L16 -96 27 -69 37 -39 32 -29 23 -41 12 -65 9 -42 24 -18 21 -4 32 0 10 0 7 -15 -6 -29 -20 -12 -22 -2 -42 0 -37 -8 -32 -11 -34 -24 -20 -49 -26 -66 -42 -47 -50 -28 -56 -25 -53 -49 -37 -81 Z');
  head ??= new Path2D('M-15 10 -20 -15 -16 -30 -7 -20 1 -35 9 -19 17 -12 31 -7 26 2 12 7 0 15 Z');
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale * facing, scale);
  const fur = ctx.createLinearGradient(-28, -105, 30, -18);
  fur.addColorStop(0, '#71807b'); fur.addColorStop(.3, '#3e4b4b'); fur.addColorStop(.65, '#252c2c'); fur.addColorStop(1, '#181e20');
  ctx.fillStyle = fur;
  ctx.strokeStyle = '#252d30';
  ctx.lineWidth = 1.6;
  ctx.fill(body); ctx.stroke(body);
  ctx.save(); ctx.clip(body);
  for (let i = 0; i < 96; i++) {
    const fx = -49 + hash2(i, 2, 18) * 85, fy = -111 + hash2(i, 3, 5) * 107;
    ctx.strokeStyle = i % 3 ? '#9eaba642' : '#0c171a80';
    ctx.beginPath(); ctx.moveTo(fx,fy);ctx.quadraticCurveTo(fx+2,fy+3,fx-2,fy+6);ctx.stroke();
  }
  ctx.restore();
  ctx.translate(-2, -107);
  ctx.rotate(.1 + .16 * Math.sin(time * 1.8));
  ctx.fill(head); ctx.stroke(head);
  ctx.fillStyle = '#98a398'; ctx.beginPath(); ctx.moveTo(-8,-16); ctx.lineTo(7,-17); ctx.lineTo(20,-9); ctx.lineTo(8,-6); ctx.fill();
  ctx.fillStyle = '#e7dc9b'; ctx.fillRect(10, -12, 3, 2); ctx.fillStyle = '#0e1618'; ctx.fillRect(26,-8,5,3);
  ctx.restore();
}

// The cub's bound, painted as six keys and filled in between (tools/gait-inbetween.py): sixteen cels, eight to a
// row, its lowest paw on the ground line of each. A cel is half the size of the pack sheet's paintings.
const CUB_RUN = { frames: 16, columns: 8, width: 192, height: 152, ground: 148, scale: .56, boundsPerSecond: 3 };

// Its moves off the run (tools/pack-run.py `cub`), in the run's geometry: standing, three drawings down to flat on
// its belly, that flat pose bristling, lifting its head, pushing up, springing into its run; then the vault over a
// defence: take-off, rising, the top, coming down.
export const CUB_MOVES = { sheet: 'epic_cub_moves', columns: 4, width: 192, height: 152, ground: 148, scale: .56, centre: 0 } as const;
const CUB_FLAT = 3, CUB_BRISTLING = 4, CUB_LOOKING = 5, CUB_PUSHING = 6, CUB_SPRINGING = 7, CUB_VAULT = 8;

/** The cel of the cub `crouch` of the way down to flat (0 standing), trembling or not, at `time`. */
export function cubCrouchCel(crouch: number, shiver: boolean, time: number): number {
  if (crouch < .15) return 0;
  if (crouch < .45) return 1;
  if (crouch < .8) return 2;
  // A shiver is the flat drawing and its bristling twin, swapped a few times a second.
  return shiver && Math.floor(time * 7) % 2 === 1 ? CUB_BRISTLING : CUB_FLAT;
}

/** The cel of a cub getting up from `crouch` into its run (1 flat, 0 up and away). */
export function cubRisingCel(crouch: number): number {
  return crouch > .7 ? CUB_LOOKING : crouch > .35 ? CUB_PUSHING : CUB_SPRINGING;
}

/** The cel of a vault at `lift` (out of the 100 of its top), going up or coming down; undefined near the ground,
 * where the run carries it. */
export function cubVaultCel(lift: number, rising: boolean): number | undefined {
  if (lift <= 10) return undefined;
  if (lift > 90) return CUB_VAULT + 2;
  return rising ? CUB_VAULT + (lift < 45 ? 0 : 1) : CUB_VAULT + 3;
}

// Whether the cub is going up: the lift handed to it is all the yard knows of a vault, so it is compared with the last.
let lastLift = { time: -1, lift: 0, rising: true };
function climbing(time: number, lift: number): boolean {
  if (time !== lastLift.time) lastLift = { time, lift, rising: time < lastLift.time ? true : lift > lastLift.lift || (lift === lastLift.lift && lastLift.rising) };
  return lastLift.rising;
}

/** The pale tail tip and the bent rear hocks distinguish the pup from either adult. `pose` is a cel of CUB_MOVES
 * the caller has chosen (a crouch, getting up); without it a standing cub stands on the first. `life` is what it does
 * of itself over a drawing it holds; without it the drawing is still. */
export function cub(ctx: CanvasRenderingContext2D, x: number, facing: number, time: number, running: boolean, lift = 0, pose?: number, life?: CubLife) {
  const stride = Math.sin(time * (running ? 13 : 5));
  const airborne=Math.min(1,lift/65);
  lightPool(ctx,x,339,32-16*airborne,6-2*airborne,'#11161cbb');
  const moves = !calmMotion() ? sprite(CUB_MOVES.sheet)?.img : undefined;
  const vault = moves && running ? cubVaultCel(lift, climbing(time, lift)) : undefined;
  const still = moves && !running ? pose ?? 0 : undefined;
  if (moves && (vault !== undefined || still !== undefined || pose !== undefined)) {
    const drawn = vault ?? pose ?? still ?? 0, alive = life && cubLives(drawn) ? sprite(CUB_ALIVE) : undefined;
    // The vault's drawings carry the reach and the tuck: the lift is the whole of its rise.
    if (!alive || !life) return cel(ctx, x, 338 - (vault !== undefined ? lift : 0), 1, facing, CUB_MOVES, moves, drawn);
    ctx.save(); ctx.translate(x, 338); ctx.scale(facing * CUB_MOVES.scale, CUB_MOVES.scale);
    ctx.translate(CUB_MOVES.centre - CUB_MOVES.width / 2, -CUB_MOVES.ground);
    drawCub(ctx, { img: moves }, alive, drawn, life);
    ctx.restore();
    return;
  }
  const run = running && !calmMotion() && lift <= 32 ? sprite('epic_cub_run')?.img : undefined;
  if (run) {
    const { frames, columns, width, height, ground, scale, boundsPerSecond } = CUB_RUN;
    const phase = ((time * boundsPerSecond) % 1 + 1) % 1, cel = Math.floor(phase * frames);
    // The cels carry the reach and the gathering themselves: what is left to add is the small rise of each bound.
    const bound = (1 - airborne) * Math.sin(Math.PI * phase) ** 2;
    ctx.save(); ctx.translate(x, 338 - lift - 3.4 * bound);
    ctx.scale(facing, 1);
    ctx.drawImage(run, cel % columns * width, Math.floor(cel / columns) * height, width, height,
      -width * scale / 2, -ground * scale, width * scale, height * scale);
    ctx.restore();
    return;
  }
  const sheet = sprite('epic_pack_art')?.img;
  if (sheet) {
    const strideFrame = running ? (calmMotion() ? 1 : Math.floor(time * 9) % 3) : 2;
    // The first cel is the long bound, all four paws off the ground.
    const frame = lift>32 ? 0 : strideFrame;
    const breath = !running && !calmMotion() ? 1 + Math.sin(time * 3.2) * .015 : 1;
    // The middle stride lands ten source pixels lower than the other two.
    const footY = frame === 1 ? 200 : 190;
    const bound = running && !calmMotion() ? (1-airborne)*Math.abs(Math.sin(time * 9.4)) : 0;
    ctx.save(); ctx.translate(x, 338 - lift - 3.4 * bound);
    ctx.scale(facing * (1 + .025 * bound), breath * (1 - .035 * bound));
    ctx.rotate(-.026 * bound);
    ctx.drawImage(sheet, frame * 384, 534, 384, 222, -53, -footY * .28, 107.52, 62.16);
    ctx.restore();
    return;
  }
  ctx.save(); ctx.translate(x,338 - lift); ctx.scale(facing,1);
  const rise = running ? Math.abs(stride) * 2 : 0;
  ctx.translate(0,-rise);
  ctx.lineCap = 'round';ctx.lineJoin = 'round';
  for(let i=0;i<4;i++) {
    const rear=i<2, near=i%2===0, hip=rear?-16:13;
    const step=(near===rear?stride:-stride)*(running?8:3);
    ctx.strokeStyle=near?'#545c59':'#303b3a';ctx.lineWidth=near?5:4;
    ctx.beginPath();ctx.moveTo(hip,-21);
    ctx.lineTo(hip+(rear?-5:3)+step/2,-10);
    ctx.lineTo(hip+step,-2+rise);ctx.lineTo(hip+step+3,-2+rise);ctx.stroke();
  }
  ctx.save();ctx.translate(-18,-23);ctx.rotate(.16*stride);
  ctx.fillStyle='#545e5d';ctx.fill(new Path2D('M3 -4 Q-8 -8 -17 -1 Q-28 4 -37 -2 Q-34 9 -26 11 Q-15 11 4 2 Z'));
  ctx.fillStyle='#d7d5c0';ctx.fill(new Path2D('M-26 2 Q-32 2 -37 -2 Q-34 8 -27 10 L-29 6 -24 7 Z'));ctx.restore();
  const coat=ctx.createLinearGradient(0,-48,0,-12);
  coat.addColorStop(0,'#a7aba0');coat.addColorStop(.43,'#737e79');coat.addColorStop(1,'#3e4847');ctx.fillStyle=coat;
  ctx.fill(new Path2D('M-23 -17 Q-30 -35 -12 -37 Q6 -36 11 -40 L14 -46 21 -46 26 -41 25 -28 Q22 -11 0 -11 Q-16 -10 -23 -17 Z'));
  ctx.save();ctx.translate(18,-37);ctx.rotate(.07*Math.sin(time*3));
  ctx.fillStyle='#818a7f';ctx.fill(new Path2D('M-12 -3 L-10 -18 -4 -14 3 -24 8 -14 13 -11 18 -5 27 -3 23 2 12 5 7 12 -4 10 Z'));
  ctx.fillStyle='#d2d1b9';ctx.fill(new Path2D('M4 -4 L14 -4 19 -1 25 -2 21 3 11 6 5 11 5 5 -2 7 Z'));
  ctx.fillStyle='#152326';ctx.fillRect(10,-8,3,2);ctx.fillRect(24,-4,3,3);
  ctx.restore();ctx.restore();
}
