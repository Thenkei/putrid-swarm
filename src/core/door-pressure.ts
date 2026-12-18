import { DOOR_REACH } from '../house-layout';
import { BOSS } from './data/enemies';
import { DEVICES } from './data/devices';
import { ENTRIES, LANES } from './map';
import type { DeviceRuntime, Enemy, NightSim } from './night';
import type { SectorId } from './types';

export interface DoorPressure {
  readonly seconds: number;
  /** Only grips and blows contributing to the imminent breach. */
  readonly attackers: readonly Enemy[];
}

export const mowerSpeed = (e: Enemy) => BOSS.mower.chargeSpeed * (e.lit ? .8 : 1);

/** He strikes a barrier as he enters its cell, not when he reaches
 * the centre. The barrier he has already passed cannot stop him. */
function charge(e: Enemy, devices: readonly DeviceRuntime[]) {
  const boss = e.boss;
  if (!boss || (boss.phase !== 'rev' && boss.phase !== 'charge')) return null;
  const lane = LANES[boss.sector];
  const delay = boss.phase === 'rev' ? boss.timer : 0;
  let x = e.x, y = e.y, seconds = delay;
  const barriers: number[] = [];
  for (let i = (boss.phase === 'rev' ? 0 : boss.laneIndex) + 1; i < lane.length; i++) {
    const cell = lane[i]!;
    const distance = Math.hypot(cell.x + .5 - x, cell.y + .5 - y);
    const barrier = devices.find(d => d.type === 'barrier' && d.x === cell.x && d.y === cell.y);
    if (barrier && (Math.floor(x) !== cell.x || Math.floor(y) !== cell.y)) {
      const arrival = seconds + Math.max(0, distance - .5) / mowerSpeed(e);
      if (barrier.state === 'active' && barrier.timer > arrival) return null;
      if (barrier.state === 'armed') barriers.push(barrier.id);
    }
    seconds += distance / mowerSpeed(e);
    x = cell.x + .5;
    y = cell.y + .5;
  }
  return { seconds, barriers };
}

export function blocksCharge(e: Enemy, device: DeviceRuntime, devices: readonly DeviceRuntime[]): boolean {
  return e.alive && e.type === 'mower' && !e.stunnedFor && !e.nettedFor &&
    !!charge(e, devices)?.barriers.includes(device.id);
}

/** Only promise the audible part of the horn's reach shown on the desk.
 * The Chief's file and the neighbours never turn for it. */
export function canDistract(horn: DeviceRuntime, e: Enemy): boolean {
  return !e.def.boss && !e.shielded && e.lureDevice === null &&
    Math.hypot(e.x - horn.x - .5, e.y - horn.y - .5) <= DEVICES.horn.reach;
}

const WARNING_SECONDS = 3;

/** Estimate at the current rate. Never extrapolate walkers, abilities
 * still on cooldown, future waves, or the carrier's signature. */
export function doorPressure(sim: NightSim, sector: SectorId): DoorPressure | null {
  let hp = sim.barricades[sector].hp;
  if (hp <= 0 || sim.cameraLost === sector || sim.outcome !== 'ongoing') return null;
  const attackers: Enemy[] = [];
  const blows: { e: Enemy; seconds: number }[] = [];
  const entry = ENTRIES[sector];
  let rate = 0;
  for (const e of sim.enemies) {
    if (!e.alive || e.ebb || e.stunnedFor || e.nettedFor || e.waitFor || e.type === 'mail') continue;
    if (e.type === 'mower' && e.boss?.sector === sector) {
      const run = charge(e, sim.devices);
      if (run && run.seconds <= WARNING_SECONDS) blows.push({e, seconds: run.seconds});
      continue;
    }
    if (e.target !== sector || e.lureDevice !== null) continue;
    if (e.action === 'attack' && e.gripTarget === sector && !e.def.windupSeconds) {
      rate += sim.doorDamage(sector, e.def.barricadeDamage);
      attackers.push(e);
    } else if (e.action === 'windup' && e.windup > 0 && e.windup <= WARNING_SECONDS &&
        Math.hypot(e.x - entry.x - .5, e.y - entry.y - .5) <= DOOR_REACH) {
      blows.push({ e, seconds: e.windup });
    }
  }
  // With continuous bites the door can give way before the next heavy swing.
  for (const {e, seconds} of blows.sort((a, b) => a.seconds - b.seconds)) {
    if (rate * seconds >= hp) break;
    hp -= sim.doorDamage(sector, e.def.barricadeDamage);
    attackers.push(e);
    if (rate * seconds >= hp) return {seconds, attackers};
  }
  return rate > 0 && hp <= rate * WARNING_SECONDS ? {seconds: hp / rate, attackers} : null;
}
