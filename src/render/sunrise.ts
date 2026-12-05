import { sprite } from '../engine/assets';
import { clamp01, smoothstep } from './noise';
import { project, type Point, type View } from './projection';
import { SHADOW_REACH } from './shadows';
import hareMoves from './dawn-hare.json';

/** The last CCTV shot of an ordinary night, before the morning report. */
export const SUNRISE_SECONDS = 4.8;
export const SUNRISE_LIT_AT = 4.3;
export const SWALLOW_CALL_AT = 2.25;
export const FLOWER_STAGGER = .48;
export const sunlight = (age: number | undefined): number => smoothstep(0, SUNRISE_LIT_AT, age ?? 0);

const row = { hare: 0, swallow: 1, butterfly: 2, daisies: 3 } as const;

// The hare's painted cels (tools/animal-cels.py dawn_wildlife): the four older paintings keep their numbers (crouched,
// sitting up, gathered, stretched out), the bound and the sitting up painted between them come after.
const { bound: BOUND, rise: RISE } = hareMoves.sequences;
const SITTING_UP = RISE[1]!, GATHERING = RISE[4]!;
// Where the painted atlas is missing, each new cel falls back on the older painting nearest to it.
const OLDER_HARE: Record<number, number> = { [BOUND[1]!]: 3, [BOUND[3]!]: 3, [BOUND[4]!]: 2, [SITTING_UP]: 0, [GATHERING]: 2 };

/** Cel registration is at the feet, except for the swallows, which pivot about the breast. A hare pose may be any cel
 * of the painted hare atlas (see gateHare). */
export function dawnCel(ctx: CanvasRenderingContext2D, subject: keyof typeof row, pose: number, x: number, y: number, width: number, mirror = false): void {
  const painted = subject === 'hare' ? sprite(hareMoves.sprite) : undefined;
  if (painted) {
    const { columns, cellW, cellH, footX, footY, olderCelW } = hareMoves;
    const k = width / olderCelW;
    ctx.save();
    ctx.translate(x, y);
    if (mirror) ctx.scale(-1, 1);
    ctx.drawImage(painted.img, pose % columns * cellW, Math.floor(pose / columns) * cellH, cellW, cellH, -footX * k, -footY * k, cellW * k, cellH * k);
    ctx.restore();
    return;
  }
  if (subject === 'hare') pose = OLDER_HARE[pose] ?? pose;
  const art = sprite('dawn_wildlife');
  if (!art) return;
  const w = art.w / 4, h = art.h / 4, height = width * h / w;
  ctx.save();
  ctx.translate(x, y);
  if (mirror) ctx.scale(-1, 1);
  ctx.drawImage(art.img, pose * w, row[subject] * h, w, h, -width / 2, -(subject === 'swallow' ? 92 : 174) / 196 * height, width, height);
  ctx.restore();
}

/** A pair crosses the same patch of garden on all four feeds. */
export function* firstSwallows(age: number, still: boolean) {
  if (still) return;
  for (let i = 0; i < 2; i++) {
    const flight = (age - .42 - i * .46) / 3.4;
    if (flight <= 0 || flight >= 1) continue;
    const t = flight;
    const sweep = Math.sin(Math.PI * t);
    const wing = [0, 1, 2, 1][Math.floor(flight * 21 + i) % 4]!;
    yield { x: -2 + t * 28, y: 13.4 + i * 1.45 + sweep * 3.3 - 2 * t, height: 89 + 12 * i - 31 * sweep + 11 * Math.sin(t * 7),
      pose: t > .64 && t < .86 ? 3 : wing, alpha: smoothstep(0, .09, flight) * (1 - smoothstep(.9, 1, flight)) };
  }
}

export function projectSwallow(view: View, bird: Point & { height: number }) {
  const floor = project(view, bird.x, bird.y), height = bird.height * view.zoom;
  return {
    breast: { x: floor.x, y: floor.y - height },
    shadow: { x: floor.x + SHADOW_REACH.x * height, y: floor.y + SHADOW_REACH.y * height },
  };
}

/** Painted moments in order: each cel is shown from its time until the next one's. */
const steps = (frames: readonly (readonly [number, number])[], t: number): number =>
  frames.reduce((shown, [at, frame]) => t >= at ? frame : shown, frames[0]![1]);
// One bound over the phase of its arc: gathered, the push-off, stretched out over the top, the forelegs reaching down,
// the forefeet landing as the arc comes back to the ground.
const BOUNDING = [[0, BOUND[0]!], [.06, BOUND[1]!], [.17, BOUND[2]!], [.64, BOUND[3]!], [.89, BOUND[4]!]] as const;
// On the spot: down out of the last hop, crouched, sitting up to listen, down again, gathering to bound away.
const LISTENING = [[0, GATHERING], [2.05, 0], [2.35, SITTING_UP], [2.45, 1], [4.06, SITTING_UP], [4.16, 0], [4.25, GATHERING]] as const;

/** Two short hops out of the gate, a long listen, then three bounds into the verge. `pose` is a cel for dawnCel. */
export function gateHare(time: number, still: boolean) {
  if (still) return { x: 178, y: 339, lift: 0, pose: 1, cover: 1 };
  if (time < .58 || time > 7.5) return null;
  const entry = clamp01((time - .58) / 1.4), exit = clamp01((time - 4.35) / 2.95);
  const stride = entry < 1 ? entry * 2 : exit * 3;
  const phase = stride - Math.floor(stride);
  const moving = entry < 1 || exit > 0;
  const lift = moving ? Math.sin(Math.PI * phase) * (entry < 1 ? 5.2 : 10.5) : 0;
  const pose = moving ? steps(BOUNDING, phase) : steps(LISTENING, time);
  return { x: 124 + 54 * entry + 141 * exit, y: 332 + 7 * entry - 13 * exit, lift, pose,
    cover: smoothstep(0, .27, entry) * (1 - smoothstep(.82, 1, exit)) };
}

export function flowerPose(time: number, still: boolean): number {
  return still ? 3 : Math.min(3, Math.floor(4 * smoothstep(.35, 4.75, time)));
}
