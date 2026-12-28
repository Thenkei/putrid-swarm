import type { Sprite } from '../engine/assets';
import layout from './finale-strum.json';

/**
 * The rider playing on his mower, from `finale_strum_atlas` (tools/finale-strum.py): the empty machine, and over it
 * a cycle of two beats painted key by key, one row of cels per rider (both arms, then the left one gone). Each beat
 * of the cycle is four keys: the hand crossing the strings downward, below them, crossing them upward, raised.
 */
export const STRUM = layout;

const FRAMES = layout.frames;
const CELS_PER_BEAT = FRAMES / layout.beats;
const KEY = FRAMES / layout.keys;
/** The cels where the hand crosses the strings: downward on a beat, upward between two. */
export const DOWN_STROKES = [0, 4 * KEY] as const;
export const UP_STROKES = [2 * KEY, 6 * KEY] as const;
/** The cels he waits on between strokes: the hand raised off the strings, the head thrown back (key 3, and key 7). */
export const HOLDS = [3 * KEY, 7 * KEY] as const;
/** Reduced motion: the hold, and the hand on the strings (key 2) just after a stroke. */
const STILL_STROKE = 2 * KEY;

/** The player's last stroke: when (in beats from the song's first one), and the cel it was played on. */
export interface Stroke {
  readonly beats: number;
  readonly frame: number;
}

const wrap = (frame: number): number => ((frame % FRAMES) + FRAMES) % FRAMES;

/** The hold a stroke played on `frame` runs on to: the first one at or after it. */
function holdAfter(frame: number): number {
  return HOLDS.find((hold) => hold >= frame) ?? HOLDS[0] + FRAMES;
}

/**
 * The cel shown at `beats`: from the last stroke the cycle plays on at its own pace, through the follow-through and
 * the return, and stops on the next hold, at most three quarters of a beat later; before any stroke, the hold.
 * The cel after a hold (the hand starting down, the head already coming forward) is never shown: it reads as a
 * stroke, and is nearly the stroke's own picture, so the next hit goes from the hold straight to the stroke.
 */
export function strumFrame(stroke: Stroke | null, beats: number): number {
  if (!stroke || beats < stroke.beats) return HOLDS[0];
  const played = Math.floor((beats - stroke.beats) * CELS_PER_BEAT + 1e-6);
  return wrap(Math.min(stroke.frame + played, holdAfter(stroke.frame)));
}

/**
 * A stroke at `beats`: the hand crosses the strings on that very cel, downward when the hit is nearer a beat,
 * upward when nearer the half-beat between two. Of the two rows of the cycle, the cel nearest the one he is on, so
 * he leaves a hold for the next painted key rather than jumping across the cycle.
 */
export function strokeAt(previous: Stroke | null, beats: number): Stroke {
  const from = strumFrame(previous, beats);
  const upward = wrap(Math.round(2 * beats)) % 2 === 1;
  const choices = upward ? UP_STROKES : DOWN_STROKES;
  const distance = (to: number): number => {
    const ahead = wrap(to - from);
    // Ties go forward, the way the cycle runs.
    return Math.min(ahead, FRAMES - ahead) + (ahead <= FRAMES / 2 ? 0 : 0.5);
  };
  const frame = choices.reduce((best, to) => (distance(to) < distance(best) ? to : best));
  return { beats, frame };
}

/** The cel to draw: the stroke-driven cycle, or in reduced motion the hold and a brief hand on the strings. */
export function riderFrame(stroke: Stroke | null, beats: number, still: boolean, strokeAge: number): number {
  if (still) return strokeAge < 0.14 ? STILL_STROKE : HOLDS[0];
  return strumFrame(stroke, beats);
}

/** Where cel `frame` of a rider lies in the atlas, in the atlas's own pixels. */
export function strumCel(frame: number, oneArm: boolean): { x: number; y: number } {
  const { cel } = layout;
  const row = (oneArm ? 1 : 0) * Math.ceil(FRAMES / cel.columns) + Math.floor(frame / cel.columns);
  return { x: (frame % cel.columns) * cel.w, y: cel.top + row * cel.h };
}

/** The mower and its rider on cel `frame` (riderFrame), standing on (0, 0), `h` pixels tall. */
export function drawStrummingRider(ctx: CanvasRenderingContext2D, atlas: Sprite, oneArm: boolean, h: number, frame: number): void {
  const k = h / layout.mower.h;
  const w = layout.mower.w * k;
  // The atlas may have been shipped at another width than it was baked at.
  const source = atlas.w / layout.width;
  const { cel } = layout;
  ctx.drawImage(atlas.img, 0, 0, layout.mower.w * source, layout.mower.h * source, -w / 2, -h, w, h);
  const at = strumCel(frame, oneArm);
  ctx.drawImage(atlas.img, at.x * source, at.y * source, cel.w * source, cel.h * source,
    -w / 2 + cel.x * k, -h + cel.y * k, cel.w * k, cel.h * k);
}
