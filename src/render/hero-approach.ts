import { PARKED_CAR } from '../core/map';
import { sprite, type Sprite } from '../engine/assets';
import { clipAtSill, doorSwing, houseDamageStage } from './house';
import { DOOR_OUTWARD, THRESHOLDS } from '../house-layout';
import WALK from './hero-walk.json';
import ACTS from './hero-acts.json';
import { calmMotion } from './lighting';
import { clamp01, smoothstep } from './noise';
import { TH, TW, unproject, type Point, type View } from './projection';
import { HOUSE_PAINT_SCALE, houseOffset } from './registration';
import { groundTerrainAt } from './terrainfield';

type Start = 'portail' | 'window' | 'grange';
type Foot = readonly [number, number];
type Cue = { readonly at: number; readonly sound: 'moped_door' | 'step_shed' | 'hand' | 'step_grass' | 'step_gravel'; readonly position?: Point };
const STARTS: readonly Start[] = ['portail', 'window', 'grange'];
const HERO_HEIGHT = 78;
const WALK_STEP = 0.135;
const WALK_SPEED = 3.9;
const SLOW_AT_CAR = 0.30;
const TURN_AT_CAR = 0.20;
const UNLATCH_AT = 0.20;
const FIRST_STEP = 0.51;
const INSIDE_SILL = -1.18;
const OUTSIDE_SILL = 1.25;
const HOUSE_FOOT_Y = 723;
const EAVE_Y = 486;
const FULL_HANG = .76;
const RELEASE = .80;
const LAND = .89;
const EDGE_GRIP = .41;
type GripPose = 0 | 1 | 2 | 3;
// Source landmarks on the load-bearing right hand and the lowest boot. The final pose
// belongs to the original walk sheet, where the fingers extend above the nominal cell.
const WINDOW_GRIPS = [
  [[175, 278, 454], [677, 235, 469], [1198, 103, 511], [1003, 444, 896]],
  [[180, 790, 974], [678, 740, 978], [1198, 616, 1014], [1008, 490, 921]],
] as const;
const gripScale = (pose: GripPose) => pose === 3 ? .198 : .163;
function gripReach(oneArmed: boolean, pose: GripPose): number {
  const [, handY, bootY] = WINDOW_GRIPS[oneArmed ? 1 : 0][pose];
  return (bootY - handY) * gripScale(pose);
}

// Measured relative to each cell in the original sheets. Anchor the walk below
// the hips and the descent cels at the boots, regardless of their silhouette.
const RIGHT_FEET: readonly Foot[] = [[216, 400], [218, 395], [216, 398], [219, 396], [208, 371], [217, 282], [207, 422], [220, 353]];
const RIGHT_ONE_ARM_FEET: readonly Foot[] = [[227, 431], [206, 424], [215, 433], [209, 435], [225, 454], [204, 362], [206, 447], [215, 432]];
const LEFT_FEET: readonly Foot[] = [[216, 433], [213, 417], [217, 434], [218, 421], [207, 439], [212, 422], [213, 440], [210, 427]];

// The painted walks (hero_walk, baked by tools/hero-walk.py): 16 cels per stride, down-right, down-left, down
// toward the camera, and up-right and up-left a little away from it, each with two arms then one, all starting on
// a heel so that one can take over from another mid-stride. They are driven by the distance he covers on screen
// rather than on the ground, because a painting always walks the same way: a step painted 30 pixels long is spent
// on 30 pixels of picture. The step is how far a planted boot goes back through the cel between two contacts; the
// way he walks on screen is the opposite of it, and each stretch of path is walked by the painting whose way is
// nearest its own, so that the planted boot holds still. What is left over is the angle between the two.
export type WalkWay = 'right' | 'left' | 'down' | 'up' | 'up_left';
/** The order of the walks in both atlases. */
const WAYS: readonly WalkWay[] = ['right', 'left', 'down', 'up', 'up_left'];
const stepPx = (way: WalkWay) => Math.hypot(WALK[way].step[0]!, WALK[way].step[1]!) * HERO_HEIGHT / WALK[way].height;
const stridePx = (way: WalkWay) => 2 * stepPx(way);
const heading = (way: WalkWay) => Math.atan2(-WALK[way].step[1]!, -WALK[way].step[0]!);
const turn = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
/** The painted walk for a stretch of ground: the one heading nearest to where the stretch goes on screen. */
export function wayFor(dx: number, dy: number): WalkWay {
  const angle = Math.atan2((dx + dy) * TH / 2, (dx - dy) * TW / 2);
  return WAYS.reduce((best, way) => turn(heading(way), angle) < turn(heading(best), angle) ? way : best);
}
/** Rows of the walk atlas: two per painting (a stride is 16 cels on rows of 8), in WAYS order, two-armed then one. */
const WALK_ROWS = 2 * WAYS.length * WALK.frames / WALK.columns;
/** The halt atlas has one row of WALK.haltFrames per contact a halt can start from, in the same order. */
const HALT_ROWS = 2 * WAYS.length * 2;
/** The cel shown when motion is reduced: the passing pose, standing tall on one leg, reads as walking without moving. */
const CALM_CEL = 4;
/** The halt cel he stands on once the trailing boot is down, and the passing cel the halt reaches by distance. */
const STANDING = WALK.haltFrames - 1;
const HALT_PASSING = 4;
/**
 * Seconds the trailing boot takes to come down beside the planted one after he has stopped, and to lift again
 * before he sets off: he does not move meanwhile, so it is the one part of a halt spent on time, not distance.
 */
export const SETTLE = .2;
/** How long a scene holds him on the spot while he lifts a boot to set off from standing (see SETTLE). */
export const STEP_OFF = .14;
const screenLength = (dx: number, dy: number) => Math.hypot((dx - dy) * TW / 2, (dx + dy) * TH / 2);
/** How far through the painted stride he is, from 0 to 1, his right heel coming down at 0 and his left at one half. */
export const walkPhase = (pace: number): number => ((pace % 1) + 1) % 1;

type StepSound = 'step_gravel' | 'step_shed' | 'step_grass';
/** The footstep of the ground a boot comes down on. */
export function footstepSound(at: Point): StepSound {
  const surface = groundTerrainAt(at.x, at.y);
  return surface === 'gravel' ? 'step_gravel' : surface === 'path' ? 'step_shed' : 'step_grass';
}

interface PlanLeg {
  readonly from: Point;
  readonly to: Point;
  readonly length: number;
  readonly way: WalkWay;
  /** Ground walked before it, and painted strides (unscaled) walked before it. */
  readonly start: number;
  readonly strides: number;
  /** Painted strides per unit of ground on it. */
  readonly rate: number;
}

/**
 * How the painted strides are spread along a route. He sets off from standing on the passing pose of one leg
 * (`lead`: a quarter of a stride, the right leg's, or three quarters, the left's), and when the route ends in a
 * halt the strides are stretched or squeezed a little so that the last contact falls a quarter of a stride
 * before its end: the halt sheet spends that quarter on contact, weight-down and passing, then he stands.
 */
export interface StridePlan {
  readonly legs: readonly PlanLeg[];
  readonly length: number;
  readonly lead: number;
  readonly scale: number;
  readonly halts: boolean;
  /** Phase at the end of the route. */
  readonly end: number;
  /**
   * Where the painting changes, in phase: at the passing pose nearest each bend, the boots together under him,
   * where a turn reads as a turn rather than as a jump between two drawings.
   */
  readonly turns: readonly { readonly phase: number; readonly way: WalkWay }[];
}

export function stridePlan(route: readonly Point[], options: { readonly lead?: number; readonly halts?: boolean } = {}): StridePlan {
  const lead = options.lead ?? .25;
  const halts = options.halts ?? true;
  const legs: PlanLeg[] = [];
  let start = 0, strides = 0;
  for (let i = 1; i < route.length; i++) {
    const from = route[i - 1]!, to = route[i]!;
    const dx = to.x - from.x, dy = to.y - from.y, length = Math.hypot(dx, dy);
    if (length < 1e-6) continue;
    const way = wayFor(dx, dy);
    const rate = screenLength(dx, dy) / length / stridePx(way);
    legs.push({ from, to, length, way, start, strides, rate });
    start += length;
    strides += length * rate;
  }
  // A whole number of half strides from the first passing pose to the last, the halt's included.
  const scale = halts && strides > 0 ? Math.max(1, Math.round(2 * strides)) / (2 * strides) : 1;
  const turns: { phase: number; way: WalkWay }[] = [];
  for (const leg of legs.slice(1)) {
    const bend = lead + scale * leg.strides;
    turns.push({ phase: Math.round((bend - .25) * 2) / 2 + .25, way: leg.way });
  }
  return { legs, length: start, lead, scale, halts, end: lead + scale * strides, turns };
}

function lastWhere<T>(items: readonly T[], test: (item: T) => boolean): T | undefined {
  for (let i = items.length - 1; i >= 0; i--) if (test(items[i]!)) return items[i];
  return undefined;
}

function phaseAt(plan: StridePlan, distance: number): number {
  const at = Math.min(Math.max(0, distance), plan.length);
  const leg = lastWhere(plan.legs, candidate => candidate.start <= at) ?? plan.legs[0];
  if (!leg) return plan.lead;
  return plan.lead + plan.scale * (leg.strides + (at - leg.start) * leg.rate);
}

function distanceAtPhase(plan: StridePlan, phase: number): number {
  const strides = (phase - plan.lead) / plan.scale;
  const leg = lastWhere(plan.legs, candidate => candidate.strides <= strides + 1e-9) ?? plan.legs[0];
  if (!leg) return 0;
  return Math.min(leg.start + leg.length, leg.start + (strides - leg.strides) / leg.rate);
}

export function pointAlong(plan: StridePlan, distance: number): Point {
  const at = Math.min(Math.max(0, distance), plan.length);
  const leg = lastWhere(plan.legs, candidate => candidate.start <= at) ?? plan.legs[0];
  if (!leg) return { x: 0, y: 0 };
  const t = (at - leg.start) / leg.length;
  return { x: leg.from.x + (leg.to.x - leg.from.x) * t, y: leg.from.y + (leg.to.y - leg.from.y) * t };
}

/** Which painted cel he is on. */
export interface Stride {
  readonly way: WalkWay;
  /** Strides into the walk, its fraction being the place in the cycle (see walkPhase). */
  readonly phase: number;
  /** When he is stopping, standing or setting off: the cel of the halt row, 0 at its contact to STANDING. */
  readonly halt?: number;
  /** The halt row: 0 when the halt starts on his right heel, 1 on his left. */
  readonly row?: 0 | 1;
}

const wayAt = (plan: StridePlan, phase: number): WalkWay =>
  lastWhere(plan.turns, change => change.phase <= phase + 1e-9)?.way ?? plan.legs[0]?.way ?? 'right';
const rowOf = (contact: number): 0 | 1 => walkPhase(contact + .25) < .5 ? 0 : 1;

/**
 * His cel `distance` along a planned route. `stood` is how long he has been standing at its end (the trailing
 * boot comes down), `waiting` how long he has been about to set off from its start (it lifts): both in seconds.
 */
export function strideAt(plan: StridePlan, distance: number, stood = 0, waiting?: number): Stride {
  if (waiting !== undefined && distance <= 0) {
    const row: 0 | 1 = walkPhase(plan.lead) < .5 ? 0 : 1;
    return { way: wayAt(plan, plan.lead), phase: plan.lead, row, halt: STANDING - (STANDING - HALT_PASSING) * Math.min(1, waiting / STEP_OFF) };
  }
  const phase = phaseAt(plan, distance);
  const way = wayAt(plan, phase);
  if (!plan.halts || phase < plan.end - .25 - 1e-9) return { way, phase };
  const contact = plan.end - .25;
  const halt = distance >= plan.length
    ? HALT_PASSING + (STANDING - HALT_PASSING) * Math.min(1, Math.max(0, stood) / SETTLE)
    : HALT_PASSING * Math.min(1, (phase - contact) / .25);
  return { way, phase, halt, row: rowOf(contact) };
}

/** The phase a walk sets off on after this stride: the passing pose of the leg he stopped on. */
export const leadAfter = (stride: Stride | undefined): number => stride?.row === 1 ? .75 : .25;

/**
 * Ground distances along a planned route where his heels come down between two distances walked on it: one per
 * contact of the painted stride passed after `from` and up to `to`, the halt's own contact included.
 */
export function strikesBetween(plan: StridePlan, from: number, to: number): number[] {
  const at: number[] = [];
  const last = phaseAt(plan, to);
  for (let contact = Math.floor(phaseAt(plan, from) * 2 + 1e-9) / 2 + .5; contact <= last + 1e-9; contact += .5) {
    at.push(distanceAtPhase(plan, contact));
  }
  return at;
}

/** The same, as points on the ground. */
export function footfalls(plan: StridePlan, from: number, to: number): Point[] {
  return strikesBetween(plan, from, to).map(distance => pointAlong(plan, distance));
}

interface WalkSegment {
  readonly from: Point;
  readonly to: Point;
  readonly distance: number;
  /** Its length on screen at zoom 1, whichever way the camera is turned. */
  readonly screen: number;
  readonly left: boolean;
}

export interface ApproachShot {
  readonly start: Start;
  readonly right: Sprite;
  readonly left: Sprite;
  readonly descent: Sprite | undefined;
  /** The painted walk cycle; without it the walk keeps the four cels of the departure sheet. */
  readonly cycle: Sprite | undefined;
  /** The painted halts (hero_halt); without them a halt shows the walk's own contact and passing cels. */
  readonly halts: Sprite | undefined;
  /** His painted gesture at the tin (hero_tin, see actCel); without it the scene keeps the departure sheet's crouch. */
  readonly tin: Sprite | undefined;
  /**
   * His painted way out of the window (hero_window, see windowCel), with one arm or two; without it, the descent
   * keeps the older cels with their legs stretched.
   */
  readonly window: Sprite | undefined;
  /** His painted fall when a walker seizes him on the steps (hero_fall, see fallCelAt); without it he tips over. */
  readonly fallArt: Sprite | undefined;
  readonly oneArmed: boolean;
  readonly intro: number;
  readonly duration: number;
  readonly walk: readonly WalkSegment[];
  readonly distance: number;
  /** From the hall, or from under the window, to the car: what the painted strides are spread on. */
  readonly plan: StridePlan;
  /** From the hall to the landing, stopping there, for the night he only steps out (see sampleApproach). */
  readonly doorway: StridePlan | undefined;
  /** Ground from the hall to the landing at the start of the plan; none under the window. */
  readonly door: number;
  readonly cues: readonly Cue[];
}

export interface ApproachingHero {
  readonly shot: ApproachShot;
  readonly position: Point;
  readonly lift: number;
  readonly frame: number;
  /** The painted cel, when he is on the painted walk: see Stride. */
  readonly stride?: Stride;
  readonly left: boolean;
  readonly opening: number;
  readonly windowPose?: GripPose;
  /** A cel of the painted way out of the window, drawn instead (see windowCel). */
  readonly windowCel?: number;
  /** First step inside the hall through to both boots on the landing. */
  readonly emergence?: number;
  readonly fall?: number;
  /** Seconds since a walker seized him (the night of the full moon): with the painted fall, which cel of it. */
  readonly fallen?: number;
  /** A cel of his gesture at the tin, drawn instead of the walk (see actCel). */
  readonly act?: number;
}

function housePoint(x: number, y: number): Point {
  const { dx, lift } = houseOffset(0, x, y);
  const point = unproject(THRESHOLDS.portail.view, dx, -lift);
  return { x: point.gx, y: point.gy };
}

const LANDING = housePoint(242, HOUSE_FOOT_Y);

function stepFromSill(sector: 'portail' | 'grange', distance: number): Point {
  const sill = THRESHOLDS[sector];
  const [nx, ny] = DOOR_OUTWARD[sector];
  return { x: sill.gx + nx * distance, y: sill.gy + ny * distance };
}

export function heroApproachShot(outings: number, oneArmed: boolean, houseHealth: number): ApproachShot | null {
  const right = sprite(oneArmed ? 'hero_departure_one_arm' : 'hero_departure');
  const left = sprite('hero_departure_left');
  if (!right || !left) return null;
  let start = STARTS[outings % STARTS.length] ?? 'portail';
  const damage = houseDamageStage(houseHealth);
  if (damage === 5) start = 'grange';
  else if (start === 'window' && damage >= 3) start = 'portail';
  const descent = start === 'window' ? sprite('hero_window_descent') : undefined;
  if (start === 'window' && !descent) start = 'portail';

  // Where he stops beside the wagon, with one arm or two: the painted boarding (hero_board) starts from his halt there.
  const tail = { x: PARKED_CAR.x + 2.83, y: PARKED_CAR.y + 1.22 };
  const landing = start === 'window' ? LANDING : stepFromSill(start, OUTSIDE_SILL);
  // The bends are laid so that each stretch runs the way one of the painted walks goes (see wayFor): along the
  // house toward the car, down past the end of the fence toward the camera, along the front of the wagon. A
  // stretch at a slant between two paintings would make the planted boot skate sideways. Only the last steps up
  // the side of the wagon to its door go a way none of them walks.
  const points = start === 'grange'
    ? [landing, { x: 15.41, y: 9.66 }, { x: 17.75, y: 12.28 }, tail]
    : start === 'window'
      ? [landing, { x: 14.88, y: 16.5 }, { x: 17.25, y: 16.12 }, tail]
      : [landing, { x: 11.69, y: 12.96 }, { x: 14.88, y: 16.5 }, { x: 17.25, y: 16.12 }, tail];
  const walk = points.slice(1).map((to, index) => {
    const from = points[index]!;
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    return { from, to, distance: Math.hypot(dx, dy), screen: screenLength(dx, dy), left: dx < dy };
  });
  const distance = walk.reduce((total, segment) => total + segment.distance, 0);
  const intro = start === 'window' ? (oneArmed ? 2.50 : 2.08) : (oneArmed ? 1.51 : 1.31);
  const duration = intro + distance / WALK_SPEED + SLOW_AT_CAR / 2 + TURN_AT_CAR;
  const cycle = sprite('hero_walk');
  const halts = sprite('hero_halt');
  const tin = sprite('hero_tin');
  const painted = start === 'window' ? sprite('hero_window') : undefined;
  const window = painted && ACTS.window.variants > (oneArmed ? 1 : 0) ? painted : undefined;
  const falling = sprite('hero_fall');
  const fallArt = falling && ACTS.fall.variants > (oneArmed ? 1 : 0) ? falling : undefined;
  // Through the door he is on the painted walk from the hall onward, so the steps out and the steps across the
  // yard are one stride; under the window it starts where he lands.
  const hall = start === 'window' ? [] : [stepFromSill(start, INSIDE_SILL)];
  const plan = stridePlan([...hall, ...points]);
  const doorway = start === 'window' ? undefined : stridePlan([...hall, landing]);
  const door = doorway?.length ?? 0;
  const cues: Cue[] = [];
  if (start === 'window') {
    cues.push({ at: intro * EDGE_GRIP, sound: 'hand' }, { at: intro * LAND, sound: 'step_shed' });
  } else {
    cues.push({ at: UNLATCH_AT, sound: 'moped_door' });
    if (!cycle) cues.push({ at: FIRST_STEP + .24, sound: 'step_shed' }, { at: intro - .09, sound: 'step_shed' });
  }
  const shot = { start, right, left, descent, cycle, halts, tin, window, fallArt, oneArmed, intro, duration, walk, distance, plan, doorway, door, cues };
  if (!cycle) {
    for (let stride = WALK_STEP * WALK_SPEED; stride < distance; stride += 2 * WALK_STEP * WALK_SPEED) {
      const at = timeAt(shot, door + stride);
      const { position } = sampleApproach(shot, at);
      cues.push({ at, position, sound: footstepSound(position) });
    }
    return shot;
  }
  // The painted stride lands a heel at each half stride: find where on the route, then when he is there. The
  // boards of the hall and the step sound hollow, as the two steps out of the older cels did; the yard sounds of
  // what it is made of, where the boot comes down.
  for (const strike of strikesBetween(plan, 0, plan.length)) {
    const at = timeAt(shot, strike);
    const { position } = sampleApproach(shot, at);
    cues.push(strike <= door + 1e-6 ? { at, sound: 'step_shed' } : { at, position, sound: footstepSound(position) });
  }
  // And the trailing boot coming down beside the other once he has stopped at the car.
  cues.push({ at: duration - TURN_AT_CAR + SETTLE * .8, position: tail, sound: footstepSound(tail) });
  return shot;
}

/** Ground he has covered along shot.plan at a time of the departure. */
function travelled(shot: Omit<ApproachShot, 'cues'>, time: number): number {
  const door = shot.door;
  if (time < shot.intro) {
    if (shot.start === 'window') return 0;
    // Out of the hall he gathers speed until he walks at the pace of the yard, and reaches the landing at the
    // same moment as before: no stop there, so the steps out run into the first stride across the yard.
    const run = shot.intro - FIRST_STEP, ramp = Math.min(run, Math.max(.05, 2 * (run - door / WALK_SPEED)));
    const out = Math.max(0, time - FIRST_STEP);
    const covered = out < ramp ? WALK_SPEED * out * out / (2 * ramp) : WALK_SPEED * (out - ramp / 2);
    return Math.min(door, covered);
  }
  const remaining = Math.max(0, shot.duration - TURN_AT_CAR - time);
  const walked = remaining < SLOW_AT_CAR ? shot.distance - WALK_SPEED * remaining * remaining / (2 * SLOW_AT_CAR) : WALK_SPEED * (time - shot.intro);
  return door + Math.min(shot.distance, walked);
}

/** When he has covered a distance along shot.plan: travelled() never goes back, so halve the interval. */
function timeAt(shot: Omit<ApproachShot, 'cues'>, distance: number): number {
  let low = shot.start === 'window' ? shot.intro : FIRST_STEP, high = shot.duration - TURN_AT_CAR;
  for (let i = 0; i < 48; i++) {
    const middle = (low + high) / 2;
    if (travelled(shot, middle) < distance) low = middle; else high = middle;
  }
  return high;
}

/**
 * The hero at a time of the departure. With `onLanding` he only steps out of the door and stops on the landing,
 * slowing as he reaches it (the night of the full moon): there he stands, the trailing boot coming down.
 */
export function sampleApproach(shot: ApproachShot, time: number, onLanding = false): ApproachingHero {
  const opening = shot.start === 'window' ? 1 : doorSwing(time - UNLATCH_AT, shot.intro + .03 - UNLATCH_AT, shot.intro + .45 - UNLATCH_AT);
  if (onLanding && shot.doorway) {
    const covered = shot.door * smoothstep(FIRST_STEP, shot.intro, time);
    const stride = shot.cycle ? strideAt(shot.doorway, covered, time - shot.intro) : undefined;
    const position = pointAlong(shot.doorway, covered);
    if (time >= shot.intro) return { shot, position, frame: 0, lift: 0, left: shot.start === 'portail', opening, ...(stride && { stride }) };
    const emergence = covered / shot.door;
    return { shot, position, frame: Math.floor(emergence * 4) % 4, lift: 0, left: shot.start === 'portail', opening, emergence,
      ...(stride && { stride }) };
  }
  if (shot.start !== 'window' && time < shot.intro) {
    const covered = travelled(shot, time);
    const emergence = covered / shot.door;
    return { shot, position: pointAlong(shot.plan, covered), frame: Math.floor(emergence * 4) % 4, lift: 0,
      left: shot.start === 'portail', opening, emergence, ...(shot.cycle && { stride: strideAt(shot.plan, covered) }) };
  }
  if (shot.start === 'window' && time < shot.intro && shot.window) {
    // The painted cels hold where he is on the house; lift is only how high his boots are, for his shadow.
    const windowCel = windowCelAt(clamp01(time / shot.intro));
    return { shot, position: LANDING, frame: 7, windowCel, left: false, lift: ACTS.window.lift[windowCel] ?? 0, opening: 1 };
  }
  if (shot.start === 'window' && time < shot.intro) {
    const progress = clamp01(time / shot.intro);
    const reach = gripReach(shot.oneArmed, 3);
    const hangY = EAVE_Y + reach / HOUSE_PAINT_SCALE;
    const lower = smoothstep(.34, FULL_HANG, progress);
    const fall = clamp01((progress - RELEASE) / (LAND - RELEASE));
    const bootsY = 444 + 9 * smoothstep(.05, .24, progress) + (EAVE_Y - 453) * smoothstep(.24, .34, progress)
      + (hangY - EAVE_Y) * lower + (HOUSE_FOOT_Y - hangY) * fall * fall;
    const frame = progress < .24 ? 4 : progress < FULL_HANG ? 5 : progress < LAND ? 6 : 7;
    const drop = lower * reach;
    // Change pose halfway between each pair of painted reaches. The supporting
    // hand stays on the same tile while the knees straighten underneath it.
    const windowPose = progress < EDGE_GRIP || progress >= LAND ? undefined
      : drop < (gripReach(shot.oneArmed, 0) + gripReach(shot.oneArmed, 1)) / 2 ? 0
      : drop < (gripReach(shot.oneArmed, 1) + gripReach(shot.oneArmed, 2)) / 2 ? 1
      : drop < (gripReach(shot.oneArmed, 2) + reach) / 2 ? 2 : 3;
    return { shot, position: LANDING, frame, ...(windowPose !== undefined && { windowPose }),
      left: false, lift: (HOUSE_FOOT_Y - bootsY) * HOUSE_PAINT_SCALE, opening: 1 };
  }

  const remaining = Math.max(0, shot.duration - TURN_AT_CAR - time);
  const last = shot.walk[shot.walk.length - 1]!;
  const covered = travelled(shot, time);
  const stride = shot.cycle ? strideAt(shot.plan, covered, time - (shot.duration - TURN_AT_CAR)) : undefined;
  if (remaining === 0) return { shot, position: last.to, frame: 1, left: true, lift: 0, opening, ...(stride && { stride }) };
  const walked = covered - shot.door;
  const segment = shot.walk.find((step, index) => {
    const before = shot.walk.slice(0, index).reduce((total, s) => total + s.distance, 0);
    return walked <= before + step.distance;
  }) ?? last;
  return { shot, position: pointAlong(shot.plan, covered), frame: Math.floor(walked / (WALK_SPEED * WALK_STEP)) % 4,
    left: segment.left, lift: 0, opening, ...(stride && { stride }) };
}

export const YARD_ESTABLISHING_ZOOM = 1.48;

export function approachView(shot: ApproachShot, time: number, boarding: View): View {
  // Start far enough back to read the whole walk, from the roof down to the
  // gravel. Keep the camera on the actual yard until he clears the threshold.
  const from = shot.start === 'grange' ? { cx: 11.42, cy: 7.94 }
    : { cx: 9.25, cy: 10.11 };
  const progress = smoothstep(shot.intro * .5, shot.duration, time);
  return {
    ...boarding,
    cx: from.cx + (boarding.cx - from.cx) * progress,
    cy: from.cy + (boarding.cy - from.cy) * progress,
    zoom: YARD_ESTABLISHING_ZOOM + (boarding.zoom - YARD_ESTABLISHING_ZOOM) * progress,
  };
}

export function drawApproachingHero(ctx: CanvasRenderingContext2D, hero: ApproachingHero, foot: Point, view: View): void {
  const { shot, frame, left } = hero;
  if (hero.emergence === 0) return;
  const zoom = view.zoom;
  if (hero.windowCel !== undefined && shot.window) {
    drawWindowCel(ctx, hero, shot.window, foot, zoom);
    return;
  }
  if (hero.windowPose !== undefined && shot.descent) {
    const pose = hero.windowPose;
    const hanging = pose === 3;
    const art = hanging ? shot.right : shot.descent;
    // The tall two-arm cel starts above its row on the old sheet; the new sheet
    // has a clear seam below the third pose's boot at y=524.
    const left = hanging ? 830 : pose * 512;
    const top = hanging ? (shot.oneArmed ? 474 : 424) : (shot.oneArmed ? 524 : 0);
    const bottom = hanging ? 948 : (shot.oneArmed ? 1024 : 524);
    const width = hanging ? 414 : 512;
    const sx = art.w / (hanging ? 1659 : 1536);
    const sy = art.h / (hanging ? 948 : 1024);
    const [handX, handY, bootY] = WINDOW_GRIPS[shot.oneArmed ? 1 : 0][pose];
    const scale = gripScale(pose) * zoom;
    const lipHeight = (HOUSE_FOOT_Y - EAVE_Y) * HOUSE_PAINT_SCALE;
    const drop = lipHeight - hero.lift;
    const release = Math.max(0, drop - gripReach(shot.oneArmed, 3));
    const gripY = foot.y - (lipHeight - release) * zoom;
    const destX = foot.x - 8 * zoom - (handX - left) * scale;
    const legScale = (drop - release) * zoom / (bootY - handY);
    ctx.drawImage(art.img, left * sx, top * sy, width * sx, (handY - top) * sy,
      destX, gripY - (handY - top) * scale, width * scale, (handY - top) * scale);
    ctx.drawImage(art.img, left * sx, handY * sy, width * sx, (bottom - handY) * sy,
      destX, gripY, width * scale, (bottom - handY) * legScale);
    return;
  }
  if (hero.fallen !== undefined && shot.fallArt) {
    // Its first cel is the halt he was seized on, drawn as the walk draws it, whichever halt cel that is.
    const cel = fallCelAt(calmMotion() ? FALL_DOWN : hero.fallen);
    if (cel > 0) drawFallCel(ctx, hero, shot.fallArt, cel, foot, view);
    else if (hero.stride) drawWalkCel(ctx, { ...hero, fall: 0 }, hero.stride, foot, view);
    return;
  }
  if (hero.act !== undefined && shot.tin) {
    drawReachCel(ctx, shot.tin, hero.act, shot.oneArmed, foot, view.zoom, hero.lift);
    return;
  }
  if (shot.cycle && hero.stride) {
    drawWalkCel(ctx, hero, hero.stride, foot, view);
    return;
  }
  const picture = left ? shot.left : shot.right;
  const cell = frame + (left && shot.oneArmed ? 4 : 0);
  const [x, y] = (left ? LEFT_FEET : shot.oneArmed ? RIGHT_ONE_ARM_FEET : RIGHT_FEET)[cell]!;
  const rawW = left ? 1661 : 1659;
  const rawH = left ? 947 : 948;
  const rawX = Math.round((cell % 4) * rawW / 4);
  const rawY = Math.round(Math.floor(cell / 4) * rawH / 2);
  const cellW = Math.round((cell % 4 + 1) * rawW / 4) - rawX;
  // The hanging cel's fingertips are close to the bottom of the right walk row.
  const cellH = !left && !shot.oneArmed && frame < 4 ? 418 : Math.round((Math.floor(cell / 4) + 1) * rawH / 2) - rawY;
  const scale = zoom * HERO_HEIGHT / (left ? 405 : shot.oneArmed ? 402 : 365) * (frame === 4 ? 0.87 : 1);
  ctx.save();
  if(hero.fall){
    ctx.translate(foot.x,foot.y);ctx.rotate(-1.43*hero.fall);ctx.scale(1,1-.35*hero.fall);ctx.translate(-foot.x,-foot.y);
  }
  if (hero.emergence !== undefined && shot.start !== 'window') {
    clipAtSill(ctx, view, shot.start, left ? -1 : 1);
    // Duck under the lintel and straighten as the trailing boot comes out onto the step.
    const upright = .76 + .24 * smoothstep(.5, .94, hero.emergence);
    ctx.translate(foot.x, foot.y); ctx.scale(1, upright); ctx.translate(-foot.x, -foot.y);
  }
  ctx.drawImage(picture.img, rawX * picture.w / rawW, rawY * picture.h / rawH, cellW * picture.w / rawW, cellH * picture.h / rawH,
    foot.x - x * scale, foot.y - y * scale - hero.lift * zoom, cellW * scale, cellH * scale);
  ctx.restore();
}

/**
 * One painted cel, the point under him on `foot`: a cel of the walk, or of a halt when he stops, stands or sets
 * off. Stepping out of the door it is cut at the sill and ducks under the lintel like the older cels; a fall tips
 * it over like them.
 */
function drawWalkCel(ctx: CanvasRenderingContext2D, hero: ApproachingHero, stride: Stride, foot: Point, view: View): void {
  const { shot } = hero;
  const { frames, columns, cellWidth, cellHeight, haltFrames } = WALK;
  const { footX, footY, height } = WALK[stride.way];
  const variant = 2 * WAYS.indexOf(stride.way) + (shot.oneArmed ? 1 : 0);
  const halting = stride.halt !== undefined && shot.halts;
  let art: Sprite, column: number, row: number, rows: number;
  if (halting) {
    // Standing still is a steady pose already; on the move, motion reduced keeps him on it.
    // A halt row is one row of the atlas (haltFrames ≤ columns).
    const cel = calmMotion() ? STANDING : Math.min(haltFrames - 1, Math.floor(stride.halt! + 1e-6));
    art = shot.halts!; column = cel; row = 2 * variant + (stride.row ?? 0); rows = HALT_ROWS;
  } else {
    const cel = calmMotion() ? CALM_CEL : Math.floor(walkPhase(stride.phase) * frames) % frames;
    art = shot.cycle!; column = cel % columns; row = 2 * variant + Math.floor(cel / columns); rows = WALK_ROWS;
  }
  const zoom = view.zoom;
  const sx = art.w / (columns * cellWidth);
  const sy = art.h / (rows * cellHeight);
  const scale = zoom * HERO_HEIGHT / height;
  ctx.save();
  if (hero.fall) {
    ctx.translate(foot.x, foot.y); ctx.rotate(-1.43 * hero.fall); ctx.scale(1, 1 - .35 * hero.fall); ctx.translate(-foot.x, -foot.y);
  }
  if (hero.emergence !== undefined && shot.start !== 'window') {
    clipAtSill(ctx, view, shot.start, hero.left ? -1 : 1);
    const upright = .76 + .24 * smoothstep(.5, .94, hero.emergence);
    ctx.translate(foot.x, foot.y); ctx.scale(1, upright); ctx.translate(-foot.x, -foot.y);
  }
  ctx.drawImage(art.img, column * cellWidth * sx, row * cellHeight * sy, cellWidth * sx, cellHeight * sy,
    foot.x - footX * scale, foot.y - footY * scale - hero.lift * zoom, cellWidth * scale, cellHeight * scale);
  ctx.restore();
}

/**
 * His gesture at the tin (tools/hero-acts.py): the painted keys, numbered from 0 (the up-right walk's standing
 * cel) to TIN_KEYS (the down-left walk's), with in-betweens. The cel to show at a key, fractional between two, is
 * the last one at or before it.
 */
export const TIN_KEYS = ACTS.tin.keys[ACTS.tin.keys.length - 1]!;
export function actCel(key: number): number {
  let cel = 0;
  ACTS.tin.keys.forEach((at, i) => { if (at <= key + 1e-6) cel = i; });
  return cel;
}

/**
 * Its first cel is the up-right halt's standing cel and its last the down-left halt's, each drawn on its own walk's
 * ground point and height: the cels between go from the one to the other, so the boots stay where the halts put them.
 */
export function drawReachCel(ctx: CanvasRenderingContext2D, art: Sprite, step: number, oneArm: boolean,
  foot: Point, zoom: number, lift = 0): void {
  const { cellWidth, cellHeight } = WALK;
  const cels = ACTS.tin.keys.length;
  const cel = Math.min(cels - 1, Math.max(0, Math.round(step)));
  const t = cel / (cels - 1);
  const mix = (from: number, to: number) => from + (to - from) * t;
  const footX = mix(WALK.up.footX, WALK.left.footX), footY = mix(WALK.up.footY, WALK.left.footY);
  const scale = zoom * HERO_HEIGHT / mix(WALK.up.height, WALK.left.height);
  const sx = art.w / (cels * cellWidth), sy = art.h / (2 * cellHeight);
  ctx.drawImage(art.img, cel * cellWidth * sx, (oneArm ? 1 : 0) * cellHeight * sy, cellWidth * sx, cellHeight * sy,
    foot.x - footX * scale, foot.y - footY * scale - lift * zoom, cellWidth * scale, cellHeight * scale);
}

/**
 * His fall when a walker seizes him on the steps (tools/hero-acts.py): painted keys in seconds after the hand
 * closes, from the down-left halt he stood on to lying on the ground, a struggle and back, with an in-between each.
 */
export function fallCelAt(seconds: number): number {
  let cel = 0;
  ACTS.fall.at.forEach((at, i) => { if (at <= seconds + 1e-6) cel = i; });
  return cel;
}
/** Seconds after the grab when he is down on the ground: the still shown when motion is reduced. */
const FALL_DOWN = .58;

/** A fall cel is the down-left walk's cel widened to the left, where he falls, its ground point where the walk's is. */
function drawFallCel(ctx: CanvasRenderingContext2D, hero: ApproachingHero, art: Sprite, cel: number, foot: Point, view: View): void {
  const { cellWidth, cellHeight, columns, rowsPerVariant, variants, footX, footY } = ACTS.fall;
  const row = (hero.shot.oneArmed ? rowsPerVariant : 0) + Math.floor(cel / columns);
  const sx = art.w / (columns * cellWidth), sy = art.h / (variants * rowsPerVariant * cellHeight);
  const scale = view.zoom * HERO_HEIGHT / WALK.left.height;
  ctx.drawImage(art.img, (cel % columns) * cellWidth * sx, row * cellHeight * sy, cellWidth * sx, cellHeight * sy,
    foot.x - footX * scale, foot.y - footY * scale - hero.lift * view.zoom, cellWidth * scale, cellHeight * scale);
}

/**
 * The painted way out of the window (tools/hero-acts.py): keys at fractions of the climb, from his head out of the
 * window to the walk's own cel he sets off on, with an in-between each. The cel to show is the last at or before.
 */
export function windowCelAt(progress: number): number {
  let cel = 0;
  ACTS.window.at.forEach((at, i) => { if (at <= progress + 1e-6) cel = i; });
  return cel;
}

/**
 * A window cel is a piece of the house sprite's own pixels (`crop`: its top left there and the cel pixels to one),
 * holding him alone; `foot` is where the landing is drawn, the house pixel `landing`.
 */
function drawWindowCel(ctx: CanvasRenderingContext2D, hero: ApproachingHero, art: Sprite, foot: Point, zoom: number): void {
  const { cellWidth, cellHeight, columns, rowsPerVariant, variants, crop: [left, top, perPixel], landing: [landX, landY] } = ACTS.window;
  const cel = hero.windowCel!;
  const row = (hero.shot.oneArmed ? rowsPerVariant : 0) + Math.floor(cel / columns);
  const sx = art.w / (columns * cellWidth), sy = art.h / (variants * rowsPerVariant * cellHeight);
  const k = HOUSE_PAINT_SCALE * zoom;
  ctx.drawImage(art.img, (cel % columns) * cellWidth * sx, row * cellHeight * sy, cellWidth * sx, cellHeight * sy,
    foot.x + (left! - landX!) * k, foot.y + (top! - landY!) * k, cellWidth / perPixel! * k, cellHeight / perPixel! * k);
}

/** Interior seen through the intact painted jambs during the departure. */
export function drawApproachWindow(ctx: CanvasRenderingContext2D, hero: ApproachingHero, house: Point, zoom: number): void {
  if (hero.shot.start !== 'window' || hero.opening <= 0) return;
  const { dx, lift } = houseOffset(0, 0, 0);
  ctx.save();
  ctx.translate(house.x + dx * zoom, house.y - lift * zoom);
  ctx.scale(HOUSE_PAINT_SCALE * zoom, HOUSE_PAINT_SCALE * zoom);
  ctx.globalAlpha *= hero.opening;
  ctx.beginPath();
  ctx.moveTo(212, 280);
  ctx.lineTo(268, 287);
  ctx.lineTo(268, 361);
  ctx.lineTo(212, 354);
  ctx.closePath();
  const shade = ctx.createLinearGradient(0, 280, 0, 360);
  shade.addColorStop(0, '#1c150f');
  shade.addColorStop(0.7, '#2d2118');
  shade.addColorStop(1, '#503726');
  ctx.fillStyle = shade;
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#38271c';
  ctx.stroke();
  ctx.restore();
}
