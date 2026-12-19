import { windAt } from './wind';
import sweep from './wagon-turn.json';
import ACTS from './hero-acts.json';
import { carManeuver, departureTiming, PARKED, type DepartureRoute } from '../core/car-path';
import { sprite, type Sprite } from '../engine/assets';
import { clamp01, smoothstep } from './noise';
import { PROP_FEET } from './registration';
import type { DrivewayImpact } from '../core/driveway';
import { groundMatrix, project, type Point, type View } from './projection';

export { carManeuver } from '../core/car-path';

// Seconds spent approaching, opening the door, ducking in, then pulling it shut.
// With one hand he has to turn, brace and change his grip before the door can close.
const BOARDING = [0.36, 0.65, 0.98, 1.25] as const;
const BOARDING_ONE_ARM = [0.53, 1.22, 1.94, 2.37] as const;
/**
 * The painted boarding (hero_board, tools/hero-acts.py): when each of its eight keys is reached, from his halt where
 * the walk leaves him (turned to the door, at the handle, the door opening, stepping in, sitting down, pulling it,
 * shut) to the latch, which sounds on the last. With one arm it takes him as long as the older poses did.
 */
const BOARD_KEYS = [0, .2, .34, .5, .68, .86, 1.05, BOARDING[3]] as const;
const BOARD_KEYS_ONE_ARM = [0, .3, .52, .8, 1.15, 1.55, 1.98, BOARDING_ONE_ARM[3]] as const;
const IGNITION_DELAY = 0.1;
const ROLL_DELAY = 0.45;
// Two patches on the near shoulder. Place each leaf at the rear wheel's actual
// crossing, so it stays put while the camera follows the walk from the house.
const laneLeaves = (route: DepartureRoute) => Array.from({ length: 11 }, (_, i) => {
  const patch = i < 6 ? 0 : 1;
  const at = departureTiming(route).forwardAt + .42 + patch * .48 + (i % 6) * .035;
  const { position, yaw } = carManeuver(at, route);
  const side = .70 + .08 * (i % 3);
  const x = position.x + Math.sin(yaw) * .92 - Math.cos(yaw) * side;
  const y = position.y - Math.cos(yaw) * .92 - Math.sin(yaw) * side;
  return { at, x, y };
});

const LEAVES = { reverse: laneLeaves('reverse'), carefulReverse: laneLeaves('carefulReverse'), forward: laneLeaves('forward') };

/** The wake lifts dry leaves from the gravel. They spin, skim and come to rest. */
export function* wagonLeaves(secondsSinceRoll: number, route: DepartureRoute = 'reverse') {
  for (const [i, leaf] of LEAVES[route].entries()) {
    const t = clamp01((secondsSinceRoll - leaf.at) / (.80 + .10 * (i % 4)));
    const arc = 4 * t * (1 - t);
    const drift = t * (2 - t);
    const wind = windAt(leaf.at + .4 * t, leaf.x, leaf.y, i / 11, 0);
    yield {
      x: leaf.x - (.25 + .16 * (i % 4)) * drift + wind * .55 * drift,
      y: leaf.y + (.66 + .20 * (i % 5)) * drift + .14 * arc * Math.sin(i + 6 * t),
      height: (8 + i % 4 * 4.2) * arc,
      size: 2.8 + i % 3 * .55,
      angle: i * 2.1 + t * (i % 2 ? 8 : -6),
      turning: .48 + .5 * arc * Math.abs(Math.sin(11 * t + i)),
      alpha: .82,
      colour: i,
    };
  }
}

interface CarArt {
  readonly art: Sprite;
  readonly columnCut: number;
  // The car body within a cell (left, top, width and height), in source pixels.
  readonly body: readonly [number, number, number, number];
}

/** The painted boarding: the car and him in one cel, the car sprite inside it where ACTS.board.car puts it. */
interface BoardArt {
  readonly art: Sprite;
  readonly oneArmed: boolean;
  /** How many runs the atlas holds: two-armed, then one-armed. */
  readonly variants: number;
  readonly keys: readonly number[];
}

interface DepartureShot {
  readonly route: DepartureRoute;
  readonly reverseEnd: number;
  readonly boarding: CarArt;
  /** Without it the four older poses are switched as before. */
  readonly board: BoardArt | undefined;
  /** His turn round to the door when he arrives facing the camera (hero_board_turn): halt, quarter, three quarters. */
  readonly turnRound: Sprite | undefined;
  readonly turn: Sprite;
  readonly poseEnds: readonly number[];
  readonly latchAt: number;
  readonly ignitionAt: number;
  readonly rollAt: number;
  readonly forwardAt: number;
  readonly duration: number;
}

export type DepartingCar = { readonly position: Point } & (
  | { readonly kind: 'boarding'; readonly picture: CarArt; readonly pose: number; readonly board?: BoardArt; readonly cel?: number; readonly turning?: Sprite }
  | { readonly kind: 'driving'; readonly brake: number; readonly pitch: number; readonly steer: number; readonly distance: number; readonly turn: Sprite; readonly yaw: number; readonly shake: number; readonly headlights: number }
);

export function carDepartureShot(oneArmed: boolean, route: DepartureRoute = 'reverse', checkingBehind = false): DepartureShot | null {
  const boarding = sprite(oneArmed ? 'car_boarding_one_arm' : 'car_boarding');
  const turn = sprite('car_turn_sweep');
  if (!boarding || !turn || !sprite('car_tyre')) return null;
  const poseEnds = oneArmed ? BOARDING_ONE_ARM : BOARDING;
  const latchAt = poseEnds[3];
  const timing = departureTiming(route);
  const rollAt = latchAt + ROLL_DELAY + (checkingBehind ? .8 : 0);
  // Two-armed rows first, then one-armed ones: an atlas baked before the one-armed sheet was painted has only the first.
  const painted = sprite('hero_board');
  const variants = painted ? Math.round(painted.h / (ACTS.board.rowsPerVariant * ACTS.board.cellHeight)) : 0;
  const board = painted && variants > (oneArmed ? 1 : 0)
    ? { art: painted, oneArmed, variants, keys: oneArmed ? BOARD_KEYS_ONE_ARM : BOARD_KEYS } : undefined;
  const turning = sprite('hero_board_turn');
  const turnRound = board && turning && ACTS.boardTurn.variants > (oneArmed ? 1 : 0) ? turning : undefined;
  return {
    route, reverseEnd: timing.reverseEnd, board, turnRound,
    boarding: {
      art: boarding,
      // The retouched right-hand poses start 32 px left of the atlas midpoint.
      columnCut: oneArmed ? 736 : 768,
      body: oneArmed ? [4, 7, 630, 474] : [17, 12, 621, 466],
    },
    turn,
    poseEnds,
    latchAt,
    ignitionAt: latchAt + IGNITION_DELAY,
    rollAt,
    forwardAt: rollAt + timing.forwardAt,
    duration: rollAt + timing.duration,
  };
}

/**
 * The cel of the painted boarding at a time of it: the last one at or before the key reached, keys being numbered
 * from 0 (his halt) to 7 (the door shut), fractional between two of their times.
 */
export function boardCel(keys: readonly number[], time: number): number {
  const next = keys.findIndex(at => at > time);
  const key = next < 0 ? keys.length - 1 : next === 0 ? 0 : next - 1 + (time - keys[next - 1]!) / (keys[next]! - keys[next - 1]!);
  let cel = 0;
  ACTS.board.keys.forEach((at, i) => { if (at <= key + 1e-6) cel = i; });
  return cel;
}

/** How far into the time before his first step to the door each cel of his turn round to it begins. */
const TURN_ROUND = [0, .2, .6] as const;

/**
 * `arrived` is the way the walk to the car ended on: from the barn he comes down-left, facing the camera, and turns
 * round to the door in the time the boarding gives his halt before that first step, instead of its halt seen from behind.
 */
export function departingCar(shot: DepartureShot, time: number, dusk: number, arrived?: string | null): DepartingCar {
  if (shot.board && shot.turnRound && arrived === 'left' && time < shot.board.keys[1]!) {
    const progress = time / shot.board.keys[1]!;
    const cel = TURN_ROUND.filter(at => at <= progress).length - 1;
    return { kind: 'boarding', position: PARKED, picture: shot.boarding, pose: 0, board: shot.board, cel, turning: shot.turnRound };
  }
  // The painted boarding holds its last cel, the door shut on him, from the latch until the engine turns over.
  if (shot.board && time < shot.ignitionAt) {
    return { kind: 'boarding', position: PARKED, picture: shot.boarding, pose: 0, board: shot.board, cel: boardCel(shot.board.keys, time) };
  }
  const pose = shot.poseEnds.findIndex((end) => time < end);
  if (pose >= 0) return { kind: 'boarding', position: PARKED, picture: shot.boarding, pose };
  const crank = time - shot.ignitionAt;
  const shake = crank >= 0 && crank < ROLL_DELAY - IGNITION_DELAY ? Math.sin(crank * 75) * (1 - crank / (ROLL_DELAY - IGNITION_DELAY)) : 0;
  const headlights = smoothstep(0.78, 0.96, dusk) * smoothstep(0, 0.17, crank);
  const roll = time - shot.rollAt;
  const forward = shot.forwardAt - shot.rollAt;
  const brake = shot.route === 'forward' ? 0 : smoothstep(shot.reverseEnd - .32, shot.reverseEnd - .24, roll) * (1 - smoothstep(forward, forward + .08, roll));
  // The nose lifts as the reversing wagon stops, then settles before it pulls away.
  const load = smoothstep(shot.reverseEnd - .24, shot.reverseEnd, roll);
  const rebound = smoothstep(shot.reverseEnd, forward + .12, roll);
  const pitch = shot.route === 'forward' ? 0 : -.015 * load * (1 - rebound) + .005 * Math.sin(Math.PI * rebound);
  return { kind: 'driving', turn: shot.turn, ...carManeuver(roll, shot.route), shake, headlights, brake, pitch };
}

export const BOARDING_VIEW: View = { x: 0, y: 0, w: 1280, h: 720, rot: 0, zoom: 2.74, cx: 15.62, cy: 12.93 };

// A dolly follows the vehicle, with room in the frame for the next turn. Sample
// the same path as the tyres and collisions, including the longer careful reverse.
export function departureView(route: DepartureRoute, elapsed: number): View {
  const board = BOARDING_VIEW;
  const { forwardAt, duration } = departureTiming(route);
  const unfold = smoothstep(-.26, forwardAt + .69, elapsed);
  const run = smoothstep(forwardAt, duration, elapsed);
  const follow = smoothstep(-.12, route === 'forward' ? 1.15 : forwardAt, elapsed);
  const car = carManeuver(elapsed, route).position;
  return {
    ...board,
    zoom: board.zoom - .54 * unfold + .56 * run,
    cx: board.cx + (car.x - 1.12 - board.cx) * follow,
    cy: board.cy + (car.y - 1.37 - board.cy) * follow,
  };
}

// The two rear tyres compress the gravel. Follow the actual reversing arc
// instead of connecting screen positions, even at a low frame rate.
export function tyreTracks(ctx: CanvasRenderingContext2D, view: View, route: DepartureRoute, elapsed: number, preview = false) {
  if (elapsed <= 0) return;
  ctx.save();
  ctx.transform(...groundMatrix(view));
  ctx.beginPath();
  const steps = Math.ceil(elapsed * 24);
  for (const side of [-.57, .57]) {
    for (let i = 0; i <= steps; i++) {
      const { position, yaw } = carManeuver(Math.min(elapsed,i/24), route);
      const x = position.x + Math.cos(yaw)*side + Math.sin(yaw)*.95;
      const y = position.y + Math.sin(yaw)*side - Math.cos(yaw)*.95;
      if (i === 0) ctx.moveTo(x,y);
      else ctx.lineTo(x,y);
    }
  }
  ctx.lineJoin = 'round';
  ctx.strokeStyle = preview ? '#341b0bc9' : '#351f163d';
  ctx.lineWidth = preview ? .2 : .16;
  ctx.stroke();
  ctx.setLineDash(preview ? [.32, .16] : [.034, .077]);
  ctx.lineWidth = preview ? .1 : .21;
  ctx.strokeStyle = preview ? '#ffdb84' : '#321e1736';
  ctx.stroke();
  ctx.restore();
}

/** Draw over scenery so a fence or the parked car cannot hide a threatened device. */
export function drawDrivewayImpacts(ctx: CanvasRenderingContext2D, view: View, impacts: readonly DrivewayImpact[]) {
  ctx.save();
  ctx.lineCap = ctx.lineJoin = 'round';
  for (const { before, after } of impacts) {
    const from = project(view, before.x + .5, before.y + .5);
    const to = project(view, after.x + .5, after.y + .5);
    ctx.save();
    ctx.translate(from.x, from.y);
    ctx.beginPath();
    if (after.broken) {
      ctx.moveTo(-7, -7);
      ctx.lineTo(7, 7);
      ctx.moveTo(7, -7);
      ctx.lineTo(-7, 7);
    } else {
      const length = Math.hypot(to.x - from.x, to.y - from.y);
      ctx.rotate(Math.atan2(to.y - from.y, to.x - from.x));
      ctx.moveTo(0, 0);
      ctx.lineTo(length, 0);
      ctx.moveTo(length - 8, -6);
      ctx.lineTo(length, 0);
      ctx.lineTo(length - 8, 6);
    }
    ctx.lineWidth = 8;
    ctx.strokeStyle = '#291807';
    ctx.stroke();
    ctx.lineWidth = 4;
    ctx.strokeStyle = after.broken ? '#ff8064' : '#ffda73';
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

/** Paint the two low beams on the ground before the props and the wagon are drawn. */
export function drawHeadlightPools(ctx: CanvasRenderingContext2D, view: View, car: DepartingCar): void {
  if (car.kind !== 'driving' || car.headlights <= 0) return;
  const s = Math.sin(car.yaw);
  const c = Math.cos(car.yaw);
  ctx.save();
  ctx.transform(...groundMatrix(view));
  ctx.transform(c, s, -s, c, car.position.x, car.position.y);
  ctx.globalCompositeOperation = 'screen';
  ctx.globalAlpha = car.headlights;
  for (const lamp of [-0.42, 0.42]) {
    ctx.save();
    ctx.translate(lamp, 1.36);
    ctx.scale(1, 2.5);
    const pool = ctx.createRadialGradient(0, 0.68, 0.05, 0, 1.03, 1.07);
    pool.addColorStop(0, 'rgba(255, 222, 155, 0.45)');
    pool.addColorStop(0.48, 'rgba(255, 187, 111, 0.24)');
    pool.addColorStop(1, 'rgba(255, 174, 95, 0)');
    ctx.fillStyle = pool;
    ctx.fillRect(-1.07, -0.04, 2.14, 2.14);
    ctx.restore();
  }
  ctx.restore();
}

/** The rack and wheelbase are registered to the same point as the parked yard sprite. */
export function drawDepartingCar(ctx: CanvasRenderingContext2D, car: DepartingCar, root: Point, height: number): void {
  if (car.kind === 'driving') {
    drawDrivingCar(ctx, car, root, height);
    return;
  }
  if (car.board && car.cel !== undefined) {
    drawBoardCel(ctx, car.turning ? { ...car.board, art: car.turning, variants: ACTS.boardTurn.variants } : car.board, car.cel, root, height,
      car.turning ? ACTS.boardTurn.cels : ACTS.board.columns, car.turning ? 1 : ACTS.board.rowsPerVariant);
    return;
  }
  const { art, columnCut, body } = car.picture;
  const [left, top, width, bodyHeight] = body;
  const [footX, footY] = PROP_FEET.car[0];
  const rightColumn = car.pose % 2 === 1;
  const cellW = rightColumn ? 1536 - columnCut : columnCut;
  const sourceX = rightColumn ? art.w * columnCut / 1536 : 0;
  const sourceY = Math.floor(car.pose / 2) * art.h / 2;
  const scale = height / bodyHeight;
  const x = root.x - (left + width * footX) * scale;
  const y = root.y - (top + bodyHeight * footY) * scale;
  ctx.drawImage(art.img, sourceX, sourceY, art.w * cellW / 1536, art.h / 2, x, y, cellW * scale, 512 * scale);
}

/**
 * One cel of the painted boarding. The parked car sprite lies inside it at its own registration, so the car is
 * drawn exactly where and as large as the parked car is, and he stands where his walk left him.
 */
function drawBoardCel(ctx: CanvasRenderingContext2D, board: BoardArt, cel: number, root: Point, height: number,
  columns: number, rowsPerVariant: number): void {
  // The turn round is laid on the same car, at the same size, as the boarding.
  const { cellWidth, cellHeight, car } = ACTS.board;
  const [left, top, k, carW, carH] = car as [number, number, number, number, number];
  const [footX, footY] = PROP_FEET.car[0];
  const scale = height / (carH * k);
  const x = root.x - (left + carW * k * footX) * scale;
  const y = root.y - (top + carH * k * footY) * scale;
  const row = (board.oneArmed ? rowsPerVariant : 0) + Math.floor(cel / columns);
  const sx = board.art.w / (columns * cellWidth), sy = board.art.h / (board.variants * rowsPerVariant * cellHeight);
  ctx.drawImage(board.art.img, (cel % columns) * cellWidth * sx, row * cellHeight * sy, cellWidth * sx, cellHeight * sy,
    x, y, cellWidth * scale, cellHeight * scale);
}

/** Every baked direction has the same ground pivot and pixel scale. */
function drawDrivingCar(ctx: CanvasRenderingContext2D, car: Extract<DepartingCar, { kind: 'driving' }>, root: Point, height: number): void {
  const turn = -car.yaw / (Math.PI / 2);
  const frame = Math.min(sweep.lamps.length - 1, Math.max(0, Math.round(turn * 90 / sweep.stepDegrees)));
  const [lampX, lampY, otherX, otherY, tailX, tailY] = sweep.lamps[frame]!;
  const scale = height / sweep.unit;
  const cosine = Math.cos(car.pitch) * scale, sine = Math.sin(car.pitch) * scale;
  ctx.save();
  ctx.transform(cosine, sine, -sine, cosine, root.x, root.y + height * car.shake * .009);
  ctx.translate(-sweep.pivot[0]!, -sweep.pivot[1]!);
  drawRollingWheels(ctx, frame, car.distance, car.steer);
  ctx.drawImage(car.turn.img, (frame % sweep.columns) * sweep.width, Math.floor(frame / sweep.columns) * sweep.height,
    sweep.width, sweep.height, 0, 0, sweep.width, sweep.height);
  if (car.headlights > 0) {
    glow(ctx, lampX!, lampY!, 16, car.headlights, '#ffe4a0', 'rgba(255,202,116,.65)');
    glow(ctx, otherX!, otherY!, 16, car.headlights, '#ffe4a0', 'rgba(255,202,116,.65)');
  }
  // Head-on, the rear lights are hidden by the body.
  const visible = smoothstep(.04, .20, Math.abs(turn - .5));
  if (car.brake * visible > 0) glow(ctx, tailX!, tailY!, 9, car.brake * visible, '#ff9d70', 'rgba(255,41,17,.9)');
  ctx.restore();
}

function drawRollingWheels(ctx: CanvasRenderingContext2D, frame: number, distance: number, steer: number): void {
  const rubber = sprite('car_tyre'), art = sprite('car_wheel_faces');
  if (!rubber) return;
  const bodyAngle = (frame * sweep.stepDegrees - 45) * Math.PI / 180;
  const { cell, columns, radius, halfWidth } = sweep.tyre;
  const phase = -distance / .30;
  const rollCos = Math.cos(phase), rollSin = Math.sin(phase);
  // Draw the far wheels first. The fenders and bumper cover all four afterwards.
  const near = bodyAngle < 0 ? 0 : 1;
  for (const side of [1-near, near]) for (const axle of [1, 0]) {
    const sign = side === 0 ? 1 : -1;
    const tangent = axle === 0 ? Math.tan(steer) : 0;
    // Half track / wheelbase: the inside front wheel follows the tighter circle.
    const angle = bodyAngle + Math.atan2(tangent, 1 - sign * (63/194) * tangent);
    const s = Math.sin(angle), c = Math.cos(angle);
    const [x, y] = sweep.wheels[frame]![side]![axle]!;
    const tile = Math.round(Math.atan2(Math.abs(s), Math.abs(c)) * 180 / Math.PI / sweep.stepDegrees);
    ctx.save();
    ctx.translate(x!, y!);
    // The inside of the wheel arch stays in the body plane when the tyre
    // turns away from it. Gravel should only show below the sill.
    ctx.save();
    const arch = radius + 7;
    ctx.transform(arch*Math.sin(bodyAngle), .48*arch*Math.cos(bodyAngle), 0, -arch,
      sign*halfWidth*Math.cos(bodyAngle), 3-sign*halfWidth*.48*Math.sin(bodyAngle));
    ctx.fillStyle = '#2f231b';
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, Math.PI);
    ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.scale(s*c < 0 ? -1 : 1, 1);
    ctx.drawImage(rubber.img, tile%columns*cell, Math.floor(tile/columns)*cell, cell, cell,
      -cell/2, -cell/2, cell, cell);
    ctx.restore();

    // Tread travels down the exposed face as the wheel rolls forward.
    const headOn = 1 - smoothstep(.15, .52, Math.abs(s));
    if (headOn > 0) {
      ctx.save();
      ctx.fillStyle = '#b09778';
      for (let i = 0; i < 3; i++) {
        const cycle = distance/.25 + i/3;
        const t = cycle - Math.floor(cycle);
        const arc = .35 + .92*t;
        const along = Math.cos(arc)*radius*Math.sign(c);
        ctx.save();
        ctx.transform(c, -.48*s, 0, 1, along*s, radius*Math.sin(arc) + .48*along*c);
        ctx.globalAlpha *= .42 * headOn * Math.sin(Math.PI*t);
        ctx.fillRect(-6, 0, 5, 1);
        ctx.fillRect(1, .7, 5, 1);
        ctx.restore();
      }
      ctx.restore();
    }
    // Only the outward face carries a hubcap. Its ground and vertical axes
    // are projected before spinning the paint in the plane of the wheel.
    if (art && -sign*s > .001) {
      const disc = art.h, index = side*2 + axle;
      const faceRadius = radius - 4;
      ctx.transform(s*faceRadius, .48*c*faceRadius, 0, -faceRadius,
        sign*halfWidth*c, -sign*halfWidth*.48*s);
      ctx.drawImage(art.img, (4+index)*disc, 0, disc, disc, -1, -1, 2, 2);
      ctx.transform(rollCos, rollSin, -rollSin, rollCos, 0, 0);
      ctx.drawImage(art.img, index*disc, 0, disc, disc, -.68, -.68, 1.36, 1.36);
    }
    ctx.restore();
  }
}

function glow(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, opacity: number, centre: string, edge: string): void {
  ctx.globalCompositeOperation = 'screen';
  ctx.globalAlpha = opacity;
  const light = ctx.createRadialGradient(x, y, 0, x, y, radius);
  light.addColorStop(0, centre);
  light.addColorStop(.4, edge);
  light.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = light;
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}
