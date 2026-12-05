// The painted moves of the hero of the NUIT IV tape (tools/vhs-hero.py): a side step between each pair of
// neighbouring lanes, turning the gun from one lane's aim to the other's, and a burst in each lane. Which cel shows
// is a function of where he stands and of the clock of the gun, so input shows on the very next frame and no
// change of input can make the picture jump.
import layout from './vhs-hero.json';

export const VHS_HERO_MOVES = 'epic_vhs_hero_moves';
export const vhsHeroLayout = { cellWidth: layout.cellWidth, cellHeight: layout.cellHeight, columns: layout.columns } as const;

/** Muzzle and ejection port as fractions of the cel, and the direction the gun points on screen. */
export type VhsMount = readonly [mx: number, my: number, px: number, py: number, angle: number];

/** The flash of a round is painted as a shot for this long, then the gun recovers until the next round. */
export const VHS_SHOT_HOLD = .045;
/** After the last round the gun stays raised for this long, then lowers through the raised cel. */
const RECOVER_UNTIL = .135;
const LOWER_UNTIL = .2;
/** A cel shown only between two frames still shows: shorter than a frame at 60 Hz. */
const BLINK = .012;
/** How far ahead of where he stands, in lanes, the step is shown: about one frame of his travel (5 lanes a second). */
const STEP_LEAD = .1;

export interface VhsGun {
  /** Seconds since the last round. */
  readonly sinceShot: number;
  /** Seconds since the round that opened the burst the last round belongs to. */
  readonly sinceBurst: number;
}

/**
 * The cel to draw. `position` runs from -1 (left lane) to 1 (right lane); `heading` is the sign of the move under way,
 * 0 at rest; `standing` is how long he has stood at his lane. The step from one lane to the next is painted moving
 * right: moving left plays it backwards, which is the side step the other way, leading with the other boot. Each cel
 * holds a share of the way in proportion to how much the pose changes (`stepAt`), and the picture runs a frame ahead
 * of the body, so the frame after a key press already shows the step.
 */
export function vhsHeroCel(oneArm: boolean, position: number, heading: number, standing: number, gun: VhsGun, still: boolean): number {
  const arm = layout.arms[oneArm ? 1 : 0]!;
  const lane = Math.round(position);
  const at = Math.abs(position - lane) < 1e-6;
  if (!at && !still) {
    const pair = position < 0 ? 0 : 1;
    const frames = arm.steps[pair]!;
    const shown = arm.stepAt[pair]!;
    // The picture runs a frame of travel ahead of the body: leaving a lane, the first frame is already a step.
    const through = position - (pair - 1) + Math.sign(heading) * STEP_LEAD;
    let nearest = 0;
    shown.forEach((share, i) => { if (Math.abs(share - through) < Math.abs(shown[nearest]! - through)) nearest = i; });
    return frames[nearest]!;
  }
  const [raise, shot, recover] = arm.fire[lane + 1]!;
  const idle = arm.idle[lane + 1]!;
  const { sinceShot, sinceBurst } = gun;
  if (still) return sinceShot < RECOVER_UNTIL ? raise! : idle;
  if (sinceShot >= LOWER_UNTIL) return idle;
  if (sinceShot >= RECOVER_UNTIL) return raise!;
  // The gun comes up before the first recoil of a burst, and after a step that ended in the middle of one.
  if ((sinceBurst === sinceShot && sinceShot < BLINK) || standing < BLINK) return raise!;
  return sinceShot < VHS_SHOT_HOLD ? shot! : recover!;
}

export const vhsHeroMount = (cel: number): VhsMount => layout.mounts[cel] as unknown as VhsMount;
