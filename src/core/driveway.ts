import { carManeuver, departureTiming, PARKED, REVERSE_SECONDS, type DepartureRoute } from './car-path';
import { idx, inGrid, isBuildable } from './map';
import type { Cell, DeviceInstance, DeviceTypeId, GameState, WagonWear, YardState } from './types';

interface Contact {
  readonly at: number;
  readonly sideX: number;
  readonly sideY: number;
}

// Use the wagon's oriented body throughout the reverse, turn and run down the track.
// The contact time is also the cue for the sound and the movement on screen.
function sweptCells(route: DepartureRoute) {
  const { duration } = departureTiming(route);
  const swept = new Map<number, Contact>();
  for (let frame = 0; frame <= Math.ceil(duration * 60); frame++) {
    const at = frame / 60;
    const { position, yaw } = carManeuver(at, route);
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    for (let y = Math.floor(position.y) - 2; y <= Math.floor(position.y) + 2; y++) {
      for (let x = Math.floor(position.x) - 2; x <= Math.floor(position.x) + 2; x++) {
        if (!inGrid(x, y) || swept.has(idx(x, y))) continue;
        const dx = x + .5 - position.x;
        const dy = y + .5 - position.y;
        const side = dx * c + dy * s;
        if (Math.abs(side) > .95 || Math.abs(-dx * s + dy * c) > 1.6) continue;
        const sign = side < 0 ? -1 : 1;
        swept.set(idx(x, y), { at, sideX: sign * c, sideY: sign * s });
      }
    }
  }
  return swept;
}

const paths = { reverse: sweptCells('reverse'), forward: sweptCells('forward'), carefulReverse: sweptCells('carefulReverse') };

export function departurePlan(yard: YardState, outings = 0) {
  const live = yard.devices.filter(d => !d.broken);
  const rear = live.filter(d => {
    const hit = paths.reverse.get(idx(d.x, d.y));
    // Flat spikes on the outside of the swing clear the sill. The driver
    // checks spikes directly behind a tyre, and upright equipment in the turn.
    const behindTyres = Math.abs(d.x + .5 - PARKED.x) <= .95;
    return d.y + .5 < PARKED.y && hit && hit.at <= REVERSE_SECONDS &&
      (behindTyres || WAGON_CONTACT[d.type] !== 'rollOver');
  });
  const warning = !rear.length ? null : rear.every(d => d.type === 'barrier' || d.type === 'fence')
    ? 'vo_car_watch_barriers' : 'vo_car_watch_traps';
  const clear = (route: DepartureRoute) => live.every(d => !paths[route].has(idx(d.x, d.y)));
  let route: DepartureRoute = 'reverse';
  if (warning) route = clear('forward') ? 'forward' : 'carefulReverse';
  else if (outings % 2 === 1 && clear('forward') &&
    !live.some(d => WAGON_CONTACT[d.type] !== 'rollOver' && paths.reverse.has(idx(d.x, d.y)))) route = 'forward';
  return { route, warning } as const;
}

export function onDriveway(x: number, y: number): boolean {
  return inGrid(x, y) && paths.reverse.has(idx(x, y));
}

export interface DrivewayImpact {
  readonly before: DeviceInstance;
  readonly after: DeviceInstance;
  readonly at: number;
}

const neighbours: readonly Cell[] = [
  { x: 0, y: -1 }, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 },
  { x: 1, y: -1 }, { x: 1, y: 1 }, { x: -1, y: 1 }, { x: -1, y: -1 },
];

function shoulder(device: DeviceInstance, contact: Contact, occupied: Set<number>): Cell | undefined {
  const bySide = (step: Cell) => step.x * contact.sideX + step.y * contact.sideY;
  // Prefer the nearest shoulder, on the side the body is pushing toward.
  const distance = (step: Cell) => Math.abs(step.x) + Math.abs(step.y);
  const directions = [...neighbours].sort((a, b) => distance(a) - distance(b) || bySide(b) - bySide(a));
  for (const step of directions) {
    const x = device.x + step.x;
    const y = device.y + step.y;
    if (step.x && step.y && !isBuildable(x, device.y) && !isBuildable(device.x, y)) continue;
    if (isBuildable(x, y) && !onDriveway(x, y) && !occupied.has(idx(x, y))) return { x, y };
  }
  return undefined;
}

export const WAGON_CONTACT = {
  fence: 'break', spikes: 'rollOver', net: 'break', log: 'break',
  barrier: 'break', horn: 'push', floodlight: 'break',
} as const satisfies Record<DeviceTypeId, 'break' | 'rollOver' | 'push'>;

export function drivewayImpacts(yard: YardState, route = departurePlan(yard).route): DrivewayImpact[] {
  const contacts = yard.devices.flatMap(before => {
    const contact = paths[route].get(idx(before.x, before.y));
    return contact && !before.broken && WAGON_CONTACT[before.type] !== 'rollOver' ? [{ before, contact }] : [];
  }).sort((a, b) => a.contact.at - b.contact.at || a.before.id - b.before.id);
  const occupied = new Set(yard.devices.map(d => idx(d.x, d.y)));
  const impacts: DrivewayImpact[] = [];
  for (const { before, contact } of contacts) {
    let after: DeviceInstance;
    const to = WAGON_CONTACT[before.type] === 'push' ? shoulder(before, contact, occupied) : undefined;
    if (to) {
      occupied.add(idx(to.x, to.y));
      after = { ...before, ...to };
    } else {
      after = { ...before, broken: true, hp: 0 };
    }
    impacts.push({ before, after, at: contact.at });
  }
  return impacts;
}

const visits = (state: Pick<GameState, 'locations'>) =>
  Object.values(state.locations).reduce((n, location) => n + location.visits, 0);

/** Match the upcoming departure, including the alternating exits on clear repeat trips. */
export function wagonPlan(state: Pick<GameState, 'yard' | 'locations'>) {
  const outings = visits(state);
  const plan = departurePlan(state.yard, outings);
  const impacts = drivewayImpacts(state.yard, plan.route);
  // Only a warning makes the driver take a cleared forward exit to avoid a collision.
  const frontBlockers = plan.route === 'carefulReverse'
    ? state.yard.devices.filter(d => !d.broken && crossedByWagon('forward', d.x, d.y)) : [];
  return { ...plan, outings, impacts, frontBlockers };
}
export type WagonPlan = ReturnType<typeof wagonPlan>;

export function crossedByWagon(route: DepartureRoute, x: number, y: number): boolean {
  return inGrid(x, y) && paths[route].has(idx(x, y));
}

export function driveThroughYard(yard: YardState, impacts = drivewayImpacts(yard)): YardState {
  if (!impacts.length) return yard;
  const changed = new Map(impacts.map(({ after }) => [after.id, after]));
  return { ...yard, devices: yard.devices.map(device => changed.get(device.id) ?? device) };
}

// Each trip spatters a fraction of the still-clean paint. On old saves the
// current outbound stop is the one departure that hasn't earned a visit yet.
const CLEAN_FRACTION = .85;

export function wagonWear(state: GameState): WagonWear {
  return state.wagon ?? {
    mud: 1 - CLEAN_FRACTION ** (visits(state) + Number(!!state.outbound)),
    scratches: 0,
  };
}

export function scuffedBy(scratches: number, hit: DrivewayImpact): number {
  return Math.min(1, scratches + (hit.after.broken ? .32 : .12));
}

/** Commit the same contacts to the car and yard, even when the drive is skipped.
 * A roadside stop, its continuation and the return all share one departure. */
export function passDriveway(state: GameState): GameState {
  if (state.phase !== 'day' || state.outbound || (state.where !== 'home' && state.where !== 'road')) return state;
  const { impacts } = wagonPlan(state);
  const wear = wagonWear(state);
  const mud = state.where === 'home' ? 1 - CLEAN_FRACTION * (1 - wear.mud) : wear.mud;
  return {
    ...state,
    yard: driveThroughYard(state.yard, impacts),
    wagon: { mud, scratches: impacts.reduce(scuffedBy, wear.scratches) },
  };
}
