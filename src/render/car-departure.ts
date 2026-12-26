import type { WagonCondition } from '../core/wagon-condition';
import { drawWagonLight } from './wagon-light';
import { drawWagonMotion, seatDip, wagonJolt } from './wagon-motion';
import { beamDust } from './wagon-wake';
import { calmMotion } from './lighting';
import { boardingWear, parkedWear, runningWear, wetTyres } from './wagon-wear';
import { contactShadow } from './shadows';
import { windAt } from './wind';
import sweep from './wagon-turn.json';
import ACTS from './hero-acts.json';
import ink from './wagon-board-ink.json';
import { carManeuver, departureTiming, PARKED, type DepartureRoute } from '../core/car-path';
import { sprite, type Sprite } from '../engine/assets';
import { clamp01, smoothstep } from './noise';
import { WAGON } from './registration';
import type { DrivewayImpact } from '../core/driveway';
import { groundMatrix, project, TH, TW, type Point, type View } from './projection';
import type { Particle } from './world';

export { carManeuver } from '../core/car-path';

// Seconds spent approaching, opening the door, ducking in, then pulling it shut.
// With one hand he has to turn, brace and change his grip before the door can close.
/**
 * The painted boarding (wagon_board, tools/wagon-boarding.mjs): when each of its eight keys is reached, from his halt where
 * the walk leaves him (turned to the door, at the handle, the door opening, stepping in, sitting down, pulling it,
 * shut) to the latch, which sounds on the last.
 */
const BOARD_KEYS = [0, .2, .34, .5, .68, .86, 1.05, 1.25] as const;
const BOARD_KEYS_ONE_ARM = [0, .3, .52, .8, 1.15, 1.55, 1.98, 2.37] as const;
const IGNITION_DELAY = 0.1;
const ROLL_DELAY = 0.45;

// Keep the tracks and the loose gravel under the same two tyres. The samples
// are in yard space so the wake stays behind even on a skipped render frame.
function rearContact({ position, yaw }: ReturnType<typeof carManeuver>, side: number) {
  return {
    x: position.x + Math.cos(yaw) * side + Math.sin(yaw) * .95,
    y: position.y + Math.sin(yaw) * side - Math.cos(yaw) * .95,
  };
}

function gravelContacts(route: DepartureRoute) {
  const { duration, forwardAt } = departureTiming(route);
  const contacts: (Point & { at: number; radius: number; life: number })[] = [];
  let last = 0;
  for (let tick = 1; tick <= duration * 60; tick++) {
    const at = tick / 60;
    const pose = carManeuver(at, route);
    if (Math.abs(pose.distance - last) < .38) continue;
    last = pose.distance;
    const side = contacts.length % 2 ? .57 : -.57;
    const speed = Math.abs(pose.distance - carManeuver(at - .1, route).distance) * 10;
    contacts.push({ ...rearContact(pose, side), at, radius: .46 + .15 * speed, life: at < forwardAt ? .4 : .62 });
  }
  return contacts;
}

export const GRAVEL = { reverse: gravelContacts('reverse'), carefulReverse: gravelContacts('carefulReverse'), forward: gravelContacts('forward') };

export function wagonDust(route: DepartureRoute, elapsed: number): Particle[] {
  const dust: Particle[] = [];
  for (const puff of GRAVEL[route]) {
    const age = elapsed - puff.at;
    if (age <= 0) break;
    if (age < puff.life) dust.push({ kind: 'dust', x: puff.x, y: puff.y, radius: puff.radius, life: puff.life, age });
  }
  return dust;
}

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

/** The same empty, articulated and seated rig, with Hugo's painted gestures. */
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
  readonly board: BoardArt;
  /** His turn round to the door when he arrives facing the camera (wagon_board_turn): halt, quarter, three quarters. */
  readonly turnRound: Sprite | undefined;
  readonly turn: Sprite;
  readonly latchAt: number;
  readonly ignitionAt: number;
  readonly rollAt: number;
  readonly forwardAt: number;
  readonly duration: number;
}

export type DepartingCar = { readonly position: Point } & (
  | { readonly kind: 'boarding'; readonly board: BoardArt; readonly cel: number; readonly turning?: Sprite; readonly inbetween?: number; readonly dip?: number }
  | { readonly kind: 'driving'; readonly oneArm?: boolean; readonly brake: number; readonly lookBack?: number; readonly reverseLamp?: number; readonly pitch: number; readonly steer: number; readonly distance: number; readonly turn: Sprite; readonly yaw: number; readonly shake: number; readonly headlights: number; readonly jolt?: ReturnType<typeof wagonJolt> }
);

export function wagonTurn(oneArm: boolean) {
  if (!sprite('wagon_tyres') || (oneArm && !sprite('wagon_cabin_one_arm'))) return null;
  return sprite('car_turn_sweep');
}

export function carDepartureShot(oneArmed: boolean, route: DepartureRoute = 'reverse', checkingBehind = false): DepartureShot | null {
  const painted = sprite('wagon_board');
  const turn = wagonTurn(oneArmed);
  if (!painted || !turn) return null;
  const keys = oneArmed ? BOARD_KEYS_ONE_ARM : BOARD_KEYS;
  const latchAt = keys[7];
  const timing = departureTiming(route);
  const rollAt = latchAt + ROLL_DELAY + (checkingBehind ? .8 : 0);
  return {
    route, reverseEnd: timing.reverseEnd,
    board: { art: painted, oneArmed, variants: 2, keys },
    turnRound: sprite('wagon_board_turn'),
    turn,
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
function boardFrame(keys: readonly number[], time: number) {
  const next = keys.findIndex(at => at > time);
  const key = next < 0 ? keys.length - 1 : next === 0 ? 0 : next - 1 + (time - keys[next - 1]!) / (keys[next]! - keys[next - 1]!);
  let cel = 0;
  ACTS.board.keys.forEach((at, i) => { if (at <= key + 1e-6) cel = i; });
  const index = ink.after.indexOf(cel);
  if (index < 0) return { cel };
  const halfway = (ACTS.board.keys[cel]! + ACTS.board.keys[cel + 1]!) / 2;
  return key + 1e-6 >= halfway ? { cel, inbetween: index } : { cel };
}

export function boardCel(keys: readonly number[], time: number): number {
  return boardFrame(keys, time).cel;
}

/** How far into the time before his first step to the door each cel of his turn round to it begins. */
const TURN_ROUND = [0, .2, .6] as const;

/**
 * `arrived` is the way the walk to the car ended on: from the barn he comes down-left, facing the camera, and turns
 * round to the door in the time the boarding gives his halt before that first step, instead of its halt seen from behind.
 */
export function departingCar(shot: DepartureShot, time: number, dusk: number, arrived?: string | null,
  impacts?: ReadonlyMap<number, DrivewayImpact>, load = 0): DepartingCar {
  if (shot.turnRound && arrived === 'left' && time < shot.board.keys[1]!) {
    const progress = time / shot.board.keys[1]!;
    const cel = TURN_ROUND.filter(at => at <= progress).length - 1;
    return { kind: 'boarding', position: PARKED, board: shot.board, cel, turning: shot.turnRound };
  }
  // The painted boarding holds its last cel, the door shut on him, from the latch until the engine turns over.
  if (time < shot.ignitionAt) {
    const dip = calmMotion() ? 0 : seatDip(time - shot.board.keys[5]!, load);
    return { kind: 'boarding', position: PARKED, board: shot.board, dip, ...boardFrame(shot.board.keys, time) };
  }
  const crank = time - shot.ignitionAt;
  const shake = Math.sin(crank * 58) * smoothstep(0, .04, crank) * (1 - smoothstep(.08, ROLL_DELAY - IGNITION_DELAY, crank));
  const headlights = smoothstep(.62, .9, dusk) * smoothstep(0, .17, crank);
  const roll = time - shot.rollAt;
  const forward = shot.forwardAt - shot.rollAt;
  const pose = carManeuver(roll, shot.route);
  const lookBack = shot.route === 'forward' ? 0
    : smoothstep(-.31,-.02,roll) * (1-smoothstep(.35,.91,-pose.distance));
  const reverseLamp = shot.route === 'forward' ? 0 : smoothstep(-.24, -.17, roll) * (1 - smoothstep(shot.reverseEnd, forward, roll));
  const brake = shot.route === 'forward' ? 0 : smoothstep(shot.reverseEnd - .32, shot.reverseEnd - .24, roll) * (1 - smoothstep(forward, forward + .08, roll));
  // Load the suspension under acceleration and braking. The nose changes
  // sides on screen mid-turn, so project its lift onto the visible axle span.
  const rocking = (age: number) => age <= 0 ? 0 : Math.sin(11 * age) * Math.exp(-4 * age);
  const back = shot.route === 'forward' ? 0 : rocking(roll) - rocking(roll - shot.reverseEnd + .19);
  const nose = -Math.sin(pose.yaw) - Math.cos(pose.yaw);
  const pitch = .039 * nose * (back - rocking(roll - forward)) + .004 * Math.sin(pose.distance * 5);
  const jolt = impacts?.size && !calmMotion() ? wagonJolt(shot.route, roll, impacts, load) : null;
  return { kind: 'driving', oneArm: shot.board.oneArmed, turn: shot.turn, ...pose, headlights, brake, reverseLamp, lookBack,
    shake: shake + (jolt?.heave ?? 0), pitch: pitch + (jolt?.pitch ?? 0), ...(jolt && { jolt }) };
}

export const BOARDING_VIEW: View = { x: 0, y: 0, w: 1280, h: 720, rot: 0, zoom: 2.74, cx: 15.62, cy: 12.93 };

// The same pivot runs through the door latch, starter and first tyre roll.
// Move closer as the door shuts, then let the wagon overtake the camera.
export function departureView(shot: DepartureShot, time: number): View {
  if (time <= shot.latchAt) return BOARDING_VIEW;
  const { route, rollAt, forwardAt, duration } = shot;
  const car = carManeuver(time - rollAt, route).position;
  const bend = route === 'forward' ? rollAt + 1.3 : forwardAt;
  const wide = smoothstep(rollAt - .13, bend + .44, time);
  const lead = smoothstep(bend - .68, bend + .58, time);
  const exit = smoothstep(duration - 1.65, duration, time);
  const approach = smoothstep(shot.latchAt, shot.latchAt + .55, time);
  const zoom = BOARDING_VIEW.zoom + (3.78 - BOARDING_VIEW.zoom) * approach - 1.28 * wide - .46 * exit;
  // Allow some travel across the frame on the way out of the bay.
  const drift = .58 * (1 - lead);
  const dx = -12 + drift * TW / 2 * (car.x - PARKED.x - car.y + PARKED.y) - 42 * lead + 66 * exit;
  const dy = 30 + drift * TH / 2 * (car.x - PARKED.x + car.y - PARKED.y) - 9 * lead + 6 * exit;
  return {
    ...BOARDING_VIEW, zoom,
    cx: BOARDING_VIEW.cx + approach * (car.x - dy / TH - dx / TW - BOARDING_VIEW.cx),
    cy: BOARDING_VIEW.cy + approach * (car.y - dy / TH + dx / TW - BOARDING_VIEW.cy),
  };
}

/** A close pair of crowns passes between the camera and both roads. The
 * foreground keeps moving through the cut, even while the ground changes. */
export function drawCanopyCut(ctx: CanvasRenderingContext2D, age: number) {
  if (Math.abs(age) >= .58) return;
  const beech = sprite('forest_stands_beech'), oak = sprite('forest_stands_oak');
  if (!beech || !oak) return;
  const { w, h } = BOARDING_VIEW;
  ctx.save();
  ctx.globalAlpha = 1 - smoothstep(.34, .58, Math.abs(age));
  const x = w / 2 - age * 3100;
  const y = h / 2 - age * 1488;
  ctx.drawImage(oak.img, x - 1120, y - 455, 2098, 1892);
  ctx.drawImage(beech.img, x - 867, y - 920, 1914, 2236);
  ctx.fillStyle = 'rgba(25, 16, 14, ' + (.62 * (1 - smoothstep(0, .44, Math.abs(age)))) + ')';
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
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
      const { x, y } = rearContact(carManeuver(Math.min(elapsed,i/24), route), side);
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
export function drawHeadlightPools(ctx: CanvasRenderingContext2D, view: View, car: DepartingCar, time = 0): void {
  if (car.kind !== 'driving' || car.headlights <= 0) return;
  const s = Math.sin(car.yaw);
  const c = Math.cos(car.yaw);
  ctx.save();
  ctx.transform(...groundMatrix(view));
  ctx.transform(c, s, -s, c, car.position.x, car.position.y);
  drawLowBeams(ctx, car.headlights);
  beamDust(ctx, car.position.x, car.position.y, car.yaw, time, car.headlights);
  ctx.restore();
}

/** In the wagon's ground plane, facing down the positive Y axis. */
export function drawLowBeams(ctx: CanvasRenderingContext2D, strength: number): void {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.globalAlpha = strength;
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

// Inside the dark lips of the wheel arches, in the parked painting's 480 × 363
// source pixels. The two boarding sheets share the same parked body.
const arches = 'M153 325L178 307C185 259 211 242 230 245Q257 246 254 299L266 304V362H153Z ' +
  'M369 244L383 236C385 194 406 172 421 171Q441 171 441 220L449 224V277H369Z';
let boardMasks: { tyres: Path2D; body: Path2D } | undefined;

/** Split the stationary tyres from the painted door only while the driver
 * settles. The same displacement carries the sill, glass, door and driver. */
function loadSeat(ctx: CanvasRenderingContext2D, dip: number, parked: Sprite) {
  boardMasks ??= { tyres: new Path2D(arches), body: new Path2D('M-16 -19H586V427H-16Z ' + arches) };
  const scale = ACTS.board.car[2]!;
  ctx.scale(1 / scale, 1 / scale);
  ctx.save();
  ctx.clip(boardMasks.tyres);
  ctx.drawImage(parked.img, 0, 0, WAGON.w * scale, WAGON.h * scale);
  ctx.restore();
  ctx.translate(0, dip * scale);
  ctx.clip(boardMasks.body, 'evenodd');
  ctx.scale(scale, scale);
}

/** The rack and wheelbase are registered to the same point as the parked yard sprite. */
export function drawDepartingCar(ctx: CanvasRenderingContext2D, car: DepartingCar, root: Point, height: number, condition?: WagonCondition): void {
  if (car.kind === 'driving') {
    drawDrivingCar(ctx, car, root, height, condition);
    return;
  }
  const k = height / WAGON.h;
  ctx.save();
  ctx.transform(k,0,0,k,root.x-WAGON.w*WAGON.foot[0]*k,root.y-WAGON.h*WAGON.foot[1]*k);
  for (const [x,y] of WAGON.frontContacts) contactShadow(ctx,x,y-1,21,6,.78);
  const parked = sprite(WAGON.front);
  if (car.dip && parked && typeof Path2D !== 'undefined') loadSeat(ctx, car.dip, parked);
  // Only the moving paint is stored for the intervening drawings. Keep
  // the parked car and its wear under Hugo, the glass and the open door.
  if (car.inbetween !== undefined) {
    const overlay = sprite('wagon_board_ink');
    if (overlay && parked) {
      ctx.drawImage(parked.img, 0, 0, WAGON.w, WAGON.h);
      if (condition) parkedWear(ctx, condition, false);
      const [left, top, scale] = ACTS.board.car as [number, number, number, number, number];
      const { columns, rowsPerVariant, x, y, w, h } = ink;
      const row = (car.board.oneArmed ? rowsPerVariant : 0) + Math.floor(car.inbetween / columns);
      ctx.drawImage(overlay.img, car.inbetween % columns * w, row * h, w, h,
        (x - left) / scale, (y - top) / scale, w / scale, h / scale);
      ctx.restore();
      return;
    }
  }
  drawBoardCel(ctx, car.turning ? { ...car.board, art: car.turning, variants: ACTS.boardTurn.variants } : car.board, car.cel,
    car.turning ? ACTS.boardTurn.cels : ACTS.board.columns, car.turning ? 1 : ACTS.board.rowsPerVariant, condition);
  ctx.restore();
}

/**
 * One cel of the painted boarding. The parked car sprite lies inside it at its own registration, so the car is
 * drawn exactly where and as large as the parked car is, and he stands where his walk left him.
 */
function drawBoardCel(ctx: CanvasRenderingContext2D, board: BoardArt, cel: number,
  columns: number, rowsPerVariant: number, condition?: WagonCondition): void {
  // The turn round is laid on the same car, at the same size, as the boarding.
  const { cellWidth, cellHeight, car } = ACTS.board;
  const [left, top, k] = car as [number, number, number, number, number];
  const scale = 1 / k, x = -left * scale, y = -top * scale;
  const row = (board.oneArmed ? rowsPerVariant : 0) + Math.floor(cel / columns);
  const sx = board.art.w / (columns * cellWidth), sy = board.art.h / (board.variants * rowsPerVariant * cellHeight);
  ctx.drawImage(board.art.img, (cel % columns) * cellWidth * sx, row * cellHeight * sy, cellWidth * sx, cellHeight * sy,
    x, y, cellWidth * scale, cellHeight * scale);
  if (condition) {
    ctx.save();
    ctx.transform(scale,0,0,scale,x,y);
    const variant = board.oneArmed ? 1 : 0;
    const slot = rowsPerVariant===1 ? ACTS.board.cels*2 + variant*ACTS.boardTurn.cels : variant*ACTS.board.cels;
    boardingWear(ctx,condition,slot+cel);
    ctx.restore();
  }
}

/** Paintings are denser near the turn onto the road. Select the nearest
 * heading without blending silhouettes, so every glass seal stays sharp. */
export function wagonFrame(yaw: number) {
  const angle = -yaw * 180 / Math.PI - 45;
  for (let i = 1; i < sweep.angles.length; i++) {
    if (angle < (sweep.angles[i-1]! + sweep.angles[i]!) / 2) return i-1;
  }
  return sweep.angles.length-1;
}

/** Rotate just the ink inside each rim, in its own projected wheel plane.
 * Keep the outer lip, tyre, brake shadow and surrounding paint stationary. */
function spinHubs(ctx: CanvasRenderingContext2D, art: Sprite, hubs: readonly (readonly number[])[],
  phase: number, sx: number, sy: number, resolution: number, degrees: number, lock=0) {
  const co = Math.cos(phase), si = Math.sin(phase);
  for (let i = 0; i < hubs.length; i++) {
    const [x,y,rx,ry,shear] = hubs[i]! as readonly [number,number,number,number,number];
    ctx.save();
    // Two oblique views put the chrome bumper in front of the rim.
    if (degrees === -16 && i === 0 || degrees === 22.5 && i === 1) {
      ctx.beginPath();
      const cut = degrees < 0 ? 231 : 167;
      ctx.rect(degrees < 0 ? cut : 0, 0, degrees < 0 ? sweep.width-cut : cut, sweep.height);
      ctx.clip();
    }
    // The projected steel disc opens continuously between both painted
    // steering stops. Its pivot stays inside the same contact patch.
    if (degrees===20 && i===1 && lock>0 && lock<1) {
      const first=sweep.hubs[sweep.angles.indexOf(20)]![1]!;
      const last=sweep.hubs[sweep.angles.length]![1]!;
      const axis=(j:number)=>first[j]!+(last[j]!-first[j]!)*lock;
      ctx.transform(axis(2),axis(4)*axis(2),0,axis(3),axis(0),axis(1));
    } else ctx.transform(rx, shear*rx, 0, ry, x, y);
    ctx.beginPath();
    ctx.arc(0,0,.89,0,Math.PI*2);
    ctx.clip();
    ctx.transform(co,si,-si,co,0,0);
    ctx.transform(1/rx,-shear/ry,0,1/ry,0,0);
    const r = Math.ceil(ry + Math.abs(rx*shear));
    ctx.drawImage(art.img, sx + (x-r)*resolution, sy + (y-r)*resolution,
      2*r*resolution, 2*r*resolution, -r,-r,2*r,2*r);
    ctx.restore();
  }
}

export function drawRearWheels(ctx: CanvasRenderingContext2D, art: Sprite, ferry: boolean, distance: number) {
  spinHubs(ctx, art, ferry ? WAGON.ferryHubs : WAGON.rearHubs,
    (ferry ? -1 : 1)*distance/.30, 0, 0, art.w/WAGON.w, ferry ? -135 : 135);
}

function drawDrivingCar(ctx: CanvasRenderingContext2D, car: Extract<DepartingCar, { kind: 'driving' }>, root: Point, height: number,
  condition?: WagonCondition): void {
  const frame = wagonFrame(car.yaw);
  const degrees = sweep.angles[frame]!;
  const tag = sweep.tags[frame]!;
  const scale = height / sweep.unit;
  const load = condition?.load ?? 0;
  // Rear springs compress further than the fronts. Keep the tyres and
  // their contact shadows in the original, unsprung coordinate system.
  const pitch = car.pitch - .016*load*Math.sin(degrees*Math.PI/180);
  const cosine = Math.cos(pitch) * scale, sine = Math.sin(pitch) * scale;
  const { columns, resolution, tyreTop, pivot } = sweep;
  const w = sweep.width * resolution, h = sweep.height * resolution;
  const tyres = sprite('wagon_tyres');
  if (tyres) {
    // At the change of gear the driver turns the front wheels in place.
    const lock = degrees===20 ? smoothstep(.015,.47,car.steer) : 0;
    const forward = car.steer>0 ? (sweep.forward as Record<string,number>)[tag] : undefined;
    const pose = forward ?? (lock > .56 ? sweep.angles.length : frame);
    const strip = h - tyreTop * resolution;
    const sx = pose % columns * w, sy = Math.floor(pose/columns) * strip;
    ctx.save();
    ctx.transform(scale, 0, 0, scale, root.x, root.y);
    if (degrees===0 && car.steer>0) ctx.scale(-1,1);
    ctx.translate(-pivot[0]!, -pivot[1]!);
    for (const patch of sweep.contacts[pose]!) contactShadow(ctx,patch[0]!,patch[1]!-1,23,6,.9);
    ctx.drawImage(tyres.img, sx,sy,w,strip,0,tyreTop,sweep.width,sweep.height-tyreTop);
    spinHubs(ctx,tyres,sweep.hubs[pose]!,Math.sign(degrees)*car.distance/.30,sx,sy-tyreTop*resolution,resolution,degrees,lock);
    if (condition?.wet) wetTyres(ctx,sweep.hubs[pose]!,condition.wet);
    ctx.restore();
  }
  ctx.save();
  ctx.transform(cosine, sine, -sine, cosine, root.x, root.y + height * (car.shake * .009 + load * .013));
  ctx.translate(-pivot[0]!, -pivot[1]!);
  ctx.drawImage(car.turn.img, (frame % columns) * w, Math.floor(frame / columns) * h,
    w, h, 0, 0, sweep.width, sweep.height);
  if (car.oneArm) drawCabin(ctx, frame);
  runningWear(ctx,frame,condition);
  drawWagonMotion(ctx,tag,car);
  drawWagonLight(ctx,tag,car);
  ctx.restore();
}

/** Only the visible change in Hugo's sleeve and its shadow is stored per angle. */
function drawCabin(ctx: CanvasRenderingContext2D, frame: number) {
  const patch = sprite('wagon_cabin_one_arm');
  if (!patch) return;
  const { cabin, resolution, columns } = sweep;
  const w = cabin.w * resolution, h = cabin.h * resolution;
  ctx.drawImage(patch.img, frame % columns * w, Math.floor(frame / columns) * h, w, h,
    cabin.x, cabin.y, cabin.w, cabin.h);
}
