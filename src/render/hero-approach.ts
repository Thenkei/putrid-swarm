import { PARKED_CAR } from '../core/map';
import { sprite, type Sprite } from '../engine/assets';
import { clipAtSill, doorSwing, houseDamageStage } from './house';
import { DOOR_OUTWARD, THRESHOLDS } from '../house-layout';
import WALK from './hero-walk.json';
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

// The painted walks (hero_walk, baked by tools/hero-walk.py): 16 cels per stride, down-right and down-left, each
// with two arms then one. They are driven by the distance he covers on screen rather than on the ground, because
// the path turns while a painting always walks the same way: a step painted 30 pixels long is spent on 30 pixels
// of picture, so the planted boot holds still whichever way the segment runs. The step is the gap between his
// boots at a contact; it is shorter down-left, where the stride comes more toward the camera.
type WalkWay = typeof WALK.right;
const way = (left: boolean): WalkWay => left ? WALK.left : WALK.right;
const stridePx = (left: boolean) => 2 * Math.hypot(way(left).step[0]!, way(left).step[1]!) * HERO_HEIGHT / way(left).height;
/** Rows of the atlas: two per walk, right then left, each two-armed then one-armed. */
const WALK_ROWS = 4 * WALK.frames / WALK.columns;
/** The cel shown when motion is reduced: the passing pose, standing tall on one leg, reads as walking without moving. */
const CALM_CEL = 4;
const screenLength = (dx: number, dy: number) => Math.hypot((dx - dy) * TW / 2, (dx + dy) * TH / 2);
/** How far through the painted stride he is, from 0 to 1, a heel coming down at 0 and at one half. */
export const walkPhase = (pace: number): number => pace % 1;

/**
 * Strides walked along a route after `distance` on the ground: what turns the painted cycle. A segment heading
 * down-left (dx < dy, as the departure decides) is paced on the left-hand walk, any other on the right-hand one.
 */
export function walkedStrides(route: readonly Point[], distance: number): number {
  let strides = 0, left = distance;
  for (let i = 1; i < route.length && left > 0; i++) {
    const dx = route[i]!.x - route[i - 1]!.x, dy = route[i]!.y - route[i - 1]!.y;
    const length = Math.hypot(dx, dy);
    if (length === 0) continue;
    const covered = Math.min(length, left);
    strides += screenLength(dx, dy) * covered / length / stridePx(dx < dy);
    left -= covered;
  }
  return strides;
}

type StepSound = 'step_gravel' | 'step_shed' | 'step_grass';
/** The footstep of the ground a boot comes down on. */
export function footstepSound(at: Point): StepSound {
  const surface = groundTerrainAt(at.x, at.y);
  return surface === 'gravel' ? 'step_gravel' : surface === 'path' ? 'step_shed' : 'step_grass';
}

/**
 * Where his heels come down along a route between two distances walked on it: one point per contact of the
 * painted stride (every half stride, see walkedStrides) passed after `from` and up to `to`. Nothing once he has
 * stopped, since the strides stop with the route.
 */
export function footfalls(route: readonly Point[], from: number, to: number): Point[] {
  const falls: Point[] = [];
  let next = Math.floor(2 * walkedStrides(route, from)) / 2 + .5;
  let strides = 0, walked = 0;
  for (let i = 1; i < route.length && walked < to; i++) {
    const a = route[i - 1]!, b = route[i]!;
    const dx = b.x - a.x, dy = b.y - a.y, length = Math.hypot(dx, dy);
    if (length === 0) continue;
    const rate = screenLength(dx, dy) / length / stridePx(dx < dy);
    const end = Math.min(length, to - walked);
    for (; next <= strides + end * rate + 1e-9; next += .5) {
      const along = (next - strides) / rate;
      falls.push({ x: a.x + dx * along / length, y: a.y + dy * along / length });
    }
    strides += length * rate;
    walked += length;
  }
  return falls;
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
  readonly oneArmed: boolean;
  readonly intro: number;
  readonly duration: number;
  readonly walk: readonly WalkSegment[];
  readonly distance: number;
  readonly cues: readonly Cue[];
}

export interface ApproachingHero {
  readonly shot: ApproachShot;
  readonly position: Point;
  readonly lift: number;
  readonly frame: number;
  /** Painted strides walked since he left the step, when he is walking: what turns the cycle (see walkedStrides). */
  readonly pace?: number;
  readonly left: boolean;
  readonly opening: number;
  readonly windowPose?: GripPose;
  /** First step inside the hall through to both boots on the landing. */
  readonly emergence?: number;
  readonly fall?: number;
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

  const tail = { x: PARKED_CAR.x + (oneArmed ? 2.44 : 2.83), y: PARKED_CAR.y + (oneArmed ? 1.09 : 1.22) };
  const landing = start === 'window' ? LANDING : stepFromSill(start, OUTSIDE_SILL);
  const points = start === 'grange'
    ? [landing, { x: 15.7, y: 10.22 }, { x: 17.15, y: 11.48 }, { x: 17.75, y: 12.28 }, tail]
    : [landing, { x: 12.7, y: 14.55 }, { x: 14.85, y: 16.04 }, { x: 17.25, y: 16.12 }, tail];
  const walk = points.slice(1).map((to, index) => {
    const from = points[index]!;
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    return { from, to, distance: Math.hypot(dx, dy), screen: screenLength(dx, dy), left: dx < dy };
  });
  const distance = walk.reduce((total, segment) => total + segment.distance, 0);
  const intro = start === 'window' ? (oneArmed ? 2.50 : 2.08) : (oneArmed ? 1.51 : 1.31);
  const duration = intro + distance / WALK_SPEED + SLOW_AT_CAR / 2 + TURN_AT_CAR;
  const cues: Cue[] = [];
  if (start === 'window') {
    cues.push({ at: intro * EDGE_GRIP, sound: 'hand' }, { at: intro * LAND, sound: 'step_shed' });
  } else {
    cues.push({ at: UNLATCH_AT, sound: 'moped_door' }, { at: FIRST_STEP + .24, sound: 'step_shed' }, { at: intro - .09, sound: 'step_shed' });
  }
  const cycle = sprite('hero_walk');
  const shot = { start, right, left, descent, cycle, oneArmed, intro, duration, walk, distance, cues };
  // The walk sheet is driven by distance. Keep each boot strike on its cel, including the slowdown at the car.
  for (const stride of strikes(shot)) {
    const remaining = distance - stride;
    const at = remaining < WALK_SPEED * SLOW_AT_CAR / 2
      ? duration - TURN_AT_CAR - Math.sqrt(2 * SLOW_AT_CAR * remaining / WALK_SPEED)
      : intro + stride / WALK_SPEED;
    const { position } = sampleApproach(shot, at);
    cues.push({ at, position, sound: footstepSound(position) });
  }
  return shot;
}

/** Where on the path, in ground distance, each boot comes down. */
function strikes(shot: Omit<ApproachShot, 'cues'>): number[] {
  const at: number[] = [];
  if (!shot.cycle) {
    for (let stride = WALK_STEP * WALK_SPEED; stride < shot.distance; stride += 2 * WALK_STEP * WALK_SPEED) at.push(stride);
    return at;
  }
  // The painted cycle lands a heel at each half stride, which is a different length of path on each slant:
  // look for those points segment by segment.
  let walked = 0, strides = 0;
  for (const segment of shot.walk) {
    const rate = segment.screen / stridePx(segment.left) / segment.distance;
    for (let next = Math.ceil((strides + 1e-6) * 2) / 2; next < strides + segment.distance * rate; next += .5) {
      at.push(walked + (next - strides) / rate);
    }
    walked += segment.distance;
    strides += segment.distance * rate;
  }
  return at;
}

export function sampleApproach(shot: ApproachShot, time: number): ApproachingHero {
  const opening = shot.start === 'window' ? 1 : doorSwing(time - UNLATCH_AT, shot.intro + .03 - UNLATCH_AT, shot.intro + .45 - UNLATCH_AT);
  if (shot.start !== 'window' && time < shot.intro) {
    const emergence = smoothstep(FIRST_STEP, shot.intro, time);
    const stride = INSIDE_SILL + (OUTSIDE_SILL - INSIDE_SILL) * emergence;
    return { shot, position: stepFromSill(shot.start, stride),
      frame: Math.floor(emergence * 4) % 4, lift: 0, left: shot.start === 'portail', opening, emergence };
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

  const walkTime = Math.max(0, time - shot.intro);
  const remaining = Math.max(0, shot.duration - TURN_AT_CAR - time);
  const last = shot.walk[shot.walk.length - 1]!;
  if (remaining === 0) return { shot, position: last.to, frame: 1, left: true, lift: 0, opening };
  const travelled = remaining < SLOW_AT_CAR ? shot.distance - WALK_SPEED * remaining * remaining / (2 * SLOW_AT_CAR) : WALK_SPEED * walkTime;
  let distance = travelled;
  let pace = 0;
  let segment = shot.walk[0]!;
  for (const step of shot.walk) {
    segment = step;
    if (distance <= step.distance || step === last) break;
    distance -= step.distance;
    pace += step.screen / stridePx(step.left);
  }
  const progress = clamp01(distance / segment.distance);
  pace += segment.screen * progress / stridePx(segment.left);
  const position = {
    x: segment.from.x + (segment.to.x - segment.from.x) * progress,
    y: segment.from.y + (segment.to.y - segment.from.y) * progress,
  };
  return { shot, position, frame: Math.floor(travelled / (WALK_SPEED * WALK_STEP)) % 4, pace,
    left: segment.left, lift: 0, opening };
}

export function approachView(shot: ApproachShot, time: number, boarding: View): View {
  const from = shot.start === 'window' ? { cx: 11.18, cy: 9.95, zoom: 1.85 }
    : shot.start === 'grange' ? { cx: 13.15, cy: 9.7, zoom: 2.05 } : { cx: 10.7, cy: 11.7, zoom: 2.05 };
  const progress = smoothstep(shot.intro * 0.75, shot.duration, time);
  return {
    ...boarding,
    cx: from.cx + (boarding.cx - from.cx) * progress,
    cy: from.cy + (boarding.cy - from.cy) * progress,
    zoom: from.zoom + (boarding.zoom - from.zoom) * progress,
  };
}

export function drawApproachingHero(ctx: CanvasRenderingContext2D, hero: ApproachingHero, foot: Point, view: View): void {
  const { shot, frame, left } = hero;
  if (hero.emergence === 0) return;
  const zoom = view.zoom;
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
  if (shot.cycle && hero.pace !== undefined && hero.emergence === undefined) {
    drawWalkCel(ctx, hero, shot.cycle, foot, zoom);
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

/** One cel of a painted walk, the point under him on `foot`. A fall tips it over like the older cels. */
function drawWalkCel(ctx: CanvasRenderingContext2D, hero: ApproachingHero, art: Sprite, foot: Point, zoom: number): void {
  const { frames, columns, cellWidth, cellHeight } = WALK;
  const { footX, footY, height } = way(hero.left);
  const cel = calmMotion() ? CALM_CEL : Math.floor(walkPhase(hero.pace ?? 0) * frames) % frames;
  const row = (hero.left ? 4 : 0) + (hero.shot.oneArmed ? 2 : 0) + Math.floor(cel / columns);
  const sx = art.w / (columns * cellWidth);
  const sy = art.h / (WALK_ROWS * cellHeight);
  const scale = zoom * HERO_HEIGHT / height;
  ctx.save();
  if (hero.fall) {
    ctx.translate(foot.x, foot.y); ctx.rotate(-1.43 * hero.fall); ctx.scale(1, 1 - .35 * hero.fall); ctx.translate(-foot.x, -foot.y);
  }
  ctx.drawImage(art.img, (cel % columns) * cellWidth * sx, row * cellHeight * sy, cellWidth * sx, cellHeight * sy,
    foot.x - footX * scale, foot.y - footY * scale - hero.lift * zoom, cellWidth * scale, cellHeight * scale);
  ctx.restore();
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
