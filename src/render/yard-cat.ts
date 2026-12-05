import { PARKED_CAR } from '../core/map';
import { sprite } from '../engine/assets';
import type { ApproachShot } from './hero-approach';
import { clamp01, smoothstep } from './noise';
import { project, type Point, type View } from './projection';
import moves from './yard-cat.json';

interface Perch extends Point { readonly lift: number }
// The timber and bonnet surfaces were measured in both wagon paintings.
const rack = { x: PARKED_CAR.x + 1.25, y: PARKED_CAR.y + 1.11, lift: 70 };
const bonnet = { x: PARKED_CAR.x + .97, y: PARKED_CAR.y + 2.52, lift: 38 };
const gravel = { x: PARKED_CAR.x + 1.26, y: PARKED_CAR.y + 3.86, lift: 0 };
const verge = { x: PARKED_CAR.x + .72, y: PARKED_CAR.y + 4.75, lift: 0 };

export const CAT_BONNET_AT = 1.30;
export const CAT_LANDS_AT = 1.91;
export const CAT_SETTLES_AT = 2.79;

export function catWakeTime(shot: ApproachShot): number {
  // A boot within earshot wakes it whichever side of the car the driver comes from.
  return shot.cues.find(cue => cue.position && Math.hypot(cue.position.x - rack.x, cue.position.y - rack.y) < 4)?.at ?? shot.intro;
}

export interface YardCatPose extends Perch {
  /** The older painting (`yard_cat`), and how it was squashed and tilted to act the movement. */
  readonly cel: number;
  readonly stretch: number;
  readonly tilt: number;
  /** The painted cel of `yard_cat_moves` (tools/animal-cels.py), and the breath it takes asleep or sitting. */
  readonly frame: number;
  readonly breath: number;
  /** How far the older run cels bob off the ground; the painted gallop carries its own bounds. */
  readonly bob: number;
  readonly shadow: Perch;
  readonly opacity: number;
}

const { wake: WAKE, spring: SPRING, land: LAND, run: RUN, sit: SIT, mid_a: MID_A, mid_b: MID_B } = moves.sequences;
/** Painted moments in order: each frame is shown from its time until the next one's. */
const steps = (frames: readonly (readonly [number, number])[], t: number): number =>
  frames.reduce((shown, [at, frame]) => t >= at ? frame : shown, frames[0]![1]);
// Waking, sitting up, going down into the stretch, coming out of it into the crouch and the gather, on the rack.
const RISING = [[0, WAKE[1]!], [.07, WAKE[2]!], [.30, MID_A[1]!], [.37, WAKE[3]!], [.47, WAKE[4]!], [.56, WAKE[5]!],
  [.69, SPRING[1]!], [.76, SPRING[2]!], [.84, SPRING[3]!], [.875, MID_B[4]!]] as const;
// On the bonnet: touch-down, the landing taken, the crouch, the gather and the push for the second spring.
const ON_BONNET = [[0, LAND[2]!], [.05, LAND[3]!], [.09, LAND[4]!], [.13, SPRING[3]!], [.165, MID_B[4]!]] as const;
// On the gravel: touch-down, the landing taken, and the push into the run.
const ON_GRAVEL = [[0, LAND[2]!], [.05, LAND[3]!], [.09, LAND[5]!]] as const;
// One stride of the gallop is RUN; the run is turned by the ground it covers so that it reaches RUN[2], both
// forepaws planted, as the cat brakes, which is where the sitting down starts.
const SETTLE_FROM = 2.56;
const SETTLE = [[0, SIT[0]!], [.04, SIT[1]!], [.08, SIT[2]!], [.12, MID_B[1]!], [.16, SIT[3]!], [.20, SIT[4]!]] as const;

function onSurface(at: Perch, cel: number, stretch = 1, frame = cel, breath = 1): YardCatPose {
  return { ...at, cel, stretch, tilt: 0, frame, breath, bob: 0, shadow: at, opacity: 1 };
}

function leap(from: Perch, to: Perch, t: number, height: number): YardCatPose {
  // Leave the first shadow on its own surface; the second gathers below the incoming paws.
  const near = t < .5;
  return {
    x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t,
    lift: from.lift + (to.lift - from.lift) * t + 4 * height * t * (1 - t),
    // Nose up at takeoff, forepaws down for the catch. Rotate about the belly.
    cel: 4, stretch: 1, tilt: .12 - .43 * t, shadow: near ? from : to,
    // Painted: the push off the surface, the stretched flight, the forepaws reaching down for the next one.
    frame: t < .14 ? SPRING[4]! : t < .6 ? SPRING[5]! : LAND[1]!, breath: 1, bob: 0,
    opacity: near ? 1 - smoothstep(0, .36, t) : smoothstep(.52, 1, t),
  };
}

/** Local time starts with the audible boot strike. Positions and contact shadows share the car's grid registration. */
export function sampleYardCat(t: number): YardCatPose {
  if (t < 0) {
    const breath = 1 + .025 * Math.sin(t * 4);
    return onSurface(rack, 0, breath, WAKE[0]!, breath);
  }
  if (t < .34) return onSurface(rack, 1, 1, steps(RISING, t));
  if (t < .69) return onSurface(rack, 2, .97 + .06 * Math.sin(Math.PI * (t - .34) / .35), steps(RISING, t));
  if (t < .90) return onSurface(rack, 3, 1, steps(RISING, t));
  if (t < CAT_BONNET_AT) return leap(rack, bonnet, (t - .90) / (CAT_BONNET_AT - .90), 15);
  if (t < 1.49) return onSurface(bonnet, 3, 1 - .14 * Math.sin(Math.PI * (t - CAT_BONNET_AT) / .19), steps(ON_BONNET, t - CAT_BONNET_AT));
  if (t < CAT_LANDS_AT) return leap(bonnet, gravel, (t - 1.49) / (CAT_LANDS_AT - 1.49), 11);
  if (t < CAT_LANDS_AT + .13) return onSurface(gravel, 3, .90, steps(ON_GRAVEL, t - CAT_LANDS_AT));
  if (t < CAT_SETTLES_AT) {
    const runFor = CAT_SETTLES_AT - CAT_LANDS_AT - .13;
    const run = clamp01((t - CAT_LANDS_AT - .13) / runFor);
    const distance = 1 - (1 - run) ** 1.4;
    const stride = distance * 5;
    const at = { x: gravel.x + (verge.x - gravel.x) * distance, y: gravel.y + (verge.y - gravel.y) * distance, lift: 0 };
    const braking = 1 - (1 - (SETTLE_FROM - CAT_LANDS_AT - .13) / runFor) ** 1.4;
    const gallop = Math.floor(distance * (8 * 2 + 2) / braking + 1e-9) % RUN.length;
    const frame = t < SETTLE_FROM ? RUN[gallop]! : steps(SETTLE, t - SETTLE_FROM);
    return { ...onSurface(at, 5 + Math.floor(stride) % 2, 1, frame), bob: 1.3 * Math.sin(Math.PI * stride) ** 2 };
  }
  const breath = 1 + .016 * Math.sin((t - CAT_SETTLES_AT) * 3.4);
  return onSurface(verge, 7, breath, SIT.at(-1)!, breath);
}

export function drawYardCat(ctx: CanvasRenderingContext2D, view: View, cat: YardCatPose): void {
  const painted = sprite(moves.sprite);
  const art = sprite('yard_cat');
  if (!art && !painted) return;
  const z = view.zoom;
  const paw = project(view, cat.x, cat.y);
  const shadow = project(view, cat.shadow.x, cat.shadow.y);
  ctx.save();
  ctx.translate(shadow.x, shadow.y - cat.shadow.lift * z);
  ctx.scale(9 * z, 2.8 * z);
  const shade = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  shade.addColorStop(0, 'rgba(43,29,18,.47)');
  shade.addColorStop(1, 'rgba(43,29,18,0)');
  ctx.globalAlpha *= cat.opacity;
  ctx.fillStyle = shade;
  ctx.fillRect(-1, -1, 2, 2);
  ctx.restore();
  if (painted) {
    // The painted cels hold the older paintings at their size: a pixel is a quarter of a world unit.
    const k = view.zoom * 48 / moves.olderCelW, { cellW, cellH, pawX, pawY, columns } = moves;
    ctx.save();
    ctx.translate(paw.x, paw.y - cat.lift * z);
    if (view.rot === 1) ctx.scale(-1, 1);
    ctx.scale(1, cat.breath);
    ctx.drawImage(painted.img, cat.frame % columns * cellW, Math.floor(cat.frame / columns) * cellH, cellW, cellH,
      -pawX * k, -pawY * k, cellW * k, cellH * k);
    ctx.restore();
    return;
  }
  if (!art) return;
  const w = art.w / 4, h = art.h / 2;
  const height = 32 * cat.stretch * z;
  ctx.save();
  ctx.translate(paw.x, paw.y - (cat.lift + cat.bob) * z - height * .28);
  if (view.rot === 1) ctx.scale(-1, 1);
  ctx.rotate(cat.tilt);
  ctx.drawImage(art.img, cat.cel % 4 * w, Math.floor(cat.cel / 4) * h, w, h,
    -24 * z, -height * (.875 - .28), 48 * z, height);
  ctx.restore();
}
