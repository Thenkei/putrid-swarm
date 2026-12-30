import { BARRICADE, DEVICES, HOUSE_MAX_HP, HOUSE_REPAIR } from './data/devices';
import { driveThroughYard } from './driveway';
import { sectorOf } from './map';
import { ok, RESOURCE_IDS, SECTOR_IDS, type Cost, type ResourceId, type DeviceTypeId, type GameState, type Result, type SectorId, type YardState } from './types';
import { barricadeMaxHp, fenceProblem, missingFor, repairBarricade, repairCostOf, repairDevice, repairHouse, type YardError } from './yard';

export type RepairKey = 'house' | SectorId | number;

export interface RepairSite {
  readonly key: RepairKey;
  readonly type?: DeviceTypeId;
  readonly sector?: SectorId;
  readonly hp: number;
  readonly max: number;
  readonly hours: number;
  readonly cost: Cost;
}

/** One line per site, including damaged pieces still working. Price is for one action. */
export function repairSites(yard: YardState): RepairSite[] {
  const sites: RepairSite[] = [];
  for (const sector of SECTOR_IDS) {
    const { hp, level } = yard.barricades[sector];
    const max = barricadeMaxHp(level);
    if (hp < max) sites.push({ key: sector, sector, hp, max, hours: BARRICADE.repairHours, cost: { wood: 1 } });
  }
  if (yard.houseHp < HOUSE_MAX_HP) sites.push({
    key: 'house', hp: yard.houseHp, max: HOUSE_MAX_HP, hours: HOUSE_REPAIR.hours, cost: HOUSE_REPAIR.cost,
  });
  for (const d of yard.devices) {
    const def = DEVICES[d.type];
    if (d.broken || d.hp < def.maxHp) sites.push({
      key: d.id, type: d.type, sector: sectorOf(d.x, d.y), hp: d.hp, max: def.maxHp,
      hours: def.buildHours / 2, cost: repairCostOf(d.type),
    });
  }
  return sites.sort((a, b) => a.hp / a.max - b.hp / b.max);
}

/** Time and materials to finish all the work at home. Unlike the quick button
 * this includes working but damaged traps, the house and every plank on each door. */
export function repairEstimate(yard: YardState) {
  const cost: Partial<Record<ResourceId, number>> = {};
  let hours = 0;
  let blocked = 0;
  const actions: RepairKey[] = [];
  for (const site of repairSites(yard)) {
    if (site.type && DEVICES[site.type].blocks) {
      const d = yard.devices.find(d => d.id === site.key)!;
      if (d.broken) {
        if (fenceProblem(yard, d.x, d.y)) {
          blocked++;
          continue;
        }
        yard = { ...yard, devices: yard.devices.map(device => device === d ? { ...d, broken: false } : device) };
      }
    }
    const gain = site.type ? site.max : site.key === 'house' ? HOUSE_REPAIR.amount : BARRICADE.repairPerWood;
    const steps = Math.ceil((site.max - site.hp) / gain);
    for (let i = 0; i < steps; i++) actions.push(site.key);
    hours += steps * site.hours;
    for (const id of RESOURCE_IDS) {
      const units = site.cost[id];
      if (units) cost[id] = (cost[id] ?? 0) + steps * units;
    }
  }
  return { cost, hours, blocked, actions };
}

/** At home, budget for existing damage only. On the road, include the
 * return crossing in the unload estimate, including for older saves. */
export function repairReserve(state: GameState) {
  const { cost, hours } = repairEstimate(state.where === 'home' ? state.yard : driveThroughYard(state.yard));
  return { required: missingFor(state.inventory, cost), hours };
}

export function healthAt(yard: YardState, key: RepairKey): number {
  if (typeof key === 'number') return yard.devices.find(d => d.id === key)!.hp;
  return key === 'house' ? yard.houseHp : yard.barricades[key].hp;
}

export function repairStep(state: GameState, key: RepairKey) {
  if (typeof key === 'number') return repairDevice(state, key);
  return key === 'house' ? repairHouse(state) : repairBarricade(state, key);
}

/** A draft is just a list of the same clicks the player could make in the yard.
 * Replay from the original yard when removing work or committing the whole list. */
export function repairPlan(state: GameState, steps: readonly RepairKey[]): Result<GameState, YardError> {
  let next = state;
  for (const key of steps) {
    const result = repairStep(next, key);
    if (!result.ok) return result;
    next = result.value;
  }
  return ok(next);
}
