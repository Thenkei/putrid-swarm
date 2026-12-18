import { catchesEnemy, type DeviceRuntime, type NightSim, type Opportunity, type SectorThreat } from './night';
import { blocksCharge, canDistract, type DoorPressure } from './door-pressure';
import type { SectorId } from './types';

interface CameraStatus {
  readonly sector: SectorId;
  readonly threat: SectorThreat;
  readonly doorRatio: number;
  readonly dark: boolean;
  readonly cue: boolean;
  readonly breakIn?: number | null;
}

export interface CameraPriority {
  readonly sector: SectorId;
  readonly reason: 'breached' | 'critical' | 'movement';
}

export interface TrapSignal {
  readonly device: DeviceRuntime;
  readonly slot: number;
  readonly opportunity: Opportunity;
}

/** A yellow cue must agree on the picture, tab and alert. */
export function trapOpening(sim: NightSim, id: number, queued?: ReadonlySet<number>): Opportunity | null {
  if (queued?.has(id)) return null;
  const opportunity = sim.opportunity(id);
  return opportunity.now && !sim.reachesCarrier(id) ? opportunity : null;
}

/** One specific key, across every page of the feed. A log's short sweep
 * takes precedence over a support device covering a much wider area.
 * Otherwise prefer the larger catch, keeping key order on a tie. */
export function trapSignal(sim: NightSim, sector: SectorId, queued: ReadonlySet<number>, pressure?: DoorPressure | null): TrapSignal | null {
  if (sim.cameraLost === sector || sim.awayFromDesk) return null;
  let best: TrapSignal | null = null;
  for (const [slot, device] of sim.manualDevicesIn(sector).entries()) {
    const opportunity = trapOpening(sim, device.id, queued);
    if (!opportunity) continue;
    // Do not label a remote crowd or a lamp as the answer to an imminent blow.
    if (pressure && !pressure.attackers.some(e => {
      if (device.type === 'barrier') return blocksCharge(e, device, sim.devices);
      if (device.type === 'horn') return canDistract(device, e);
      return device.type === 'log' && catchesEnemy(device, e);
    })) continue;
    if (best) {
      const log = device.type === 'log';
      const previousLog = best.device.type === 'log';
      if (previousLog && !log) continue;
      if (previousLog === log && opportunity.targets <= best.opportunity.targets) continue;
    }
    best = { device, slot, opportunity };
  }
  return best;
}

export function cameraPriority(cameras: readonly CameraStatus[], current: SectorId): CameraPriority | null {
  let target: CameraPriority | null = null;
  let bestRank = 0;
  let bestScore = 0;
  let soonest = Infinity;
  for (const { sector, threat, doorRatio, dark, cue, breakIn } of cameras) {
    // The door can still be heard after its camera goes dark.
    const count = dark ? 0 : threat.count;
    const canAct = !dark && cue;
    const score = threat.atDoor * 3 + count + (!dark && threat.boss ? 6 : 0) + (canAct ? 8 : 0);
    const remaining = dark ? Infinity : breakIn ?? Infinity;
    if (score === 0 && remaining === Infinity) continue;
    const pressured = threat.atDoor > 0 || count > 0;
    // Doors about to fall still come first. A passing crowd should not
    // bury a short opening to use a trap on another camera.
    // Someone entering now beats an impending break. A distant crowd on
    // the camera of an open door can wait until the blow is dealt with.
    const rank = threat.breached && threat.atDoor ? 5 : remaining < Infinity ? 4
      : threat.breached && pressured ? 3 : threat.atDoor > 0 && doorRatio <= 0.25 ? 2 : canAct ? 1 : 0;
    if (rank < bestRank) continue;
    if (rank === bestRank) {
      if (remaining > soonest) continue;
      if (remaining === soonest && (score < bestScore || (score === bestScore && sector !== current))) continue;
    }
    target = { sector, reason: threat.breached ? 'breached' : rank >= 2 ? 'critical' : 'movement' };
    soonest = remaining;
    bestRank = rank;
    bestScore = score;
  }
  return target;
}
