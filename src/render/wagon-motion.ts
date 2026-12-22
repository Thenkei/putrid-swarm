import { sprite } from '../engine/assets';
import { carManeuver, type DepartureRoute } from '../core/car-path';
import type { DrivewayImpact } from '../core/driveway';
import type { DepartingCar } from './car-departure';
import { smoothstep } from './noise';

type Driving = Extract<DepartingCar, { kind: 'driving' }>;

// Sample an impulse at any instant. There is no spring state to reset when
// the player scrubs the driveway or a frame spans two different contacts.
function spring(age: number, frequency: number, drag: number) {
  return age <= 0 ? 0 : Math.sin(age * frequency) * Math.exp(-drag * age);
}

/** Vertical travel in parked-car pixels. The driver's trailing boot is
 * still outside until the seated key, including on the one-arm sheet. */
export function seatDip(age: number, load: number) {
  if (age <= 0 || age >= .46) return 0;
  const settle = 1 - smoothstep(.29, .46, age);
  return settle * (1.1 * smoothstep(0, .07, age) + (3.4 - load * .65) * spring(age, 20, 7.3));
}

/** The chassis compresses on the struck side. The roof boards then lift
 * against the straps. A full boot slows the oscillation of the springs. */
export function wagonJolt(route: DepartureRoute, elapsed: number, impacts: ReadonlyMap<number, DrivewayImpact>, load: number) {
  let heave = 0, pitch = 0, boards = 0, leather = 0;
  for (const hit of impacts.values()) {
    const age = elapsed - hit.at;
    if (age <= 0 || age >= .85) continue;
    const at = carManeuver(hit.at, route);
    const speed = Math.abs(at.distance - carManeuver(hit.at - .05, route).distance) / .05;
    const side = (hit.before.x + .5 - at.position.x) - (hit.before.y + .5 - at.position.y);
    const force = (hit.after.broken ? 1 : .35) * (.44 + .56 * smoothstep(0, 6, speed));
    const t = age / Math.sqrt(1 + .4 * load);
    const kick = force * spring(t, 22, 7.6);
    heave += 1.65 * kick;
    pitch += .022 * kick * Math.max(-1, Math.min(1, side));
    boards -= force * 3.2 * spring(t - .043, 26, 8);
    leather -= force * 1.7 * spring(t - .084, 33, 8.5);
  }
  // Several adjacent cells can share one hit. Keep the rack on the roof
  // and the wheel arches within the dark backing of the tyre paintings.
  const limit = (v: number, max: number) => Math.max(-max, Math.min(max, v));
  return { heave: limit(heave, 1.45), pitch: limit(pitch, .022),
    boards: limit(boards, 2.8), leather: limit(leather, 1.45) };
}

/** Paint inside the sprung body transform. The separate hand is always
 * Hugo's right one, so the folded left sleeve stays in the original cel. */
export function drawWagonMotion(ctx: CanvasRenderingContext2D, tag: string, car: Driving): void {
  const row = tag === 'c00' ? 0 : tag === 'c03' ? 1 : tag === 'c02' ? 2 : -1;
  if (row < 0) return;
  const art = sprite('wagon_motion');
  if (!art) return;
  const { distance, shake, pitch, steer } = car;
  const layer = (r: number, col: number, dx = 0, dy = 0) => {
    const top = r < 3 && col >= 2 ? 24 : 100;
    ctx.drawImage(art.img, col * 360, r * 150, 360, 150, 72 + dx, top + dy, 240, 100);
  };

  // The head turns before the tyres move. Once clear, he leans forward
  // to look through the windscreen, crossing behind the painted pillar.
  const look = row === 0 ? car.lookBack ?? 0 : 0;
  const lean = row === 0 && (distance < -.93 || steer > .29);
  const crossing = distance < 0 ? distance > -1.08 : steer < .37;
  const road = Math.sin(distance * 1.7);
  const bump = Math.sin(distance * 5.2);
  if (look > .12) layer(3, Math.min(3, Math.floor(look * 4)));
  else if (lean) layer(4, crossing ? 1 : 0);
  else layer(row, 0, .66 * road - 2 * pitch, -.55 * shake - .66 * bump - 12 * pitch);

  // The wrist follows a short arc along the rim, independently of his gaze.
  const grip = .7 * road + 2.8 * steer;
  layer(row, 1, grip, -.56 * grip + .32 * bump);

  // The rack is fixed. The load lifts a fraction on the bumps, then the
  // leather flexes under tension and settles a little later than the boards.
  const heave = -.45 * shake - 13 * pitch - .48 * bump + (car.jolt?.boards ?? 0);
  const rebound = .38 * Math.sin(distance * 8.4) + .22 * shake + (car.jolt?.leather ?? 0);
  layer(row, 2, 0, heave);
  layer(row, 3, 0, heave + rebound);
}
