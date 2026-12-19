import { hasDaylight } from './calendar';
import { canTrySignal } from './lamp';
import { GRID_H, GRID_W } from './map';
import { canPrepareRattle } from './rattle';
import { healthAt, repairSites, repairStep } from './repairs';
import { scheduleSiren } from './siren';
import { kitchenWork } from './stove';
import { canWindTape } from './tape';
import { DEVICE_TYPE_IDS, SECTOR_IDS, type DeviceTypeId, type GameState } from './types';
import { approachCounts, prepareWatch, watchFor } from './watch';
import { decision, today, tonightPlan } from './week';
import { affordableCount, placementProblem } from './yard';

export function expectedSectors(state: GameState) {
  const seen = new Set(tonightPlan(state.day, state).waves.flatMap(wave => wave.groups.map(group => group.sector)));
  return SECTOR_IDS.filter(sector => seen.has(sector));
}

/** The most damaged site Hugo can actually mend, including a partial door repair.
 * Opening the survey will still leave every choice to the player. */
function firstRepair(state: GameState) {
  for (const site of repairSites(state.yard)) {
    const next = repairStep(state, site.key);
    if (next.ok) return { site, hp: healthAt(next.value.yard, site.key) };
  }
  return null;
}

function hedgeWork(state: GameState) {
  const set = watchFor(state, state.day);
  if (set) return approachCounts(state)(set.sector, set.kind) ? null : { kind: set.kind, recover: set.sector };
  for (const kind of ['wire', 'chimes'] as const) {
    if (SECTOR_IDS.some(sector => prepareWatch(state, kind, sector))) return { kind, recover: null };
  }
  return null;
}

function hasRoom(state: GameState, type: DeviceTypeId) {
  for (let y = 0; y < GRID_H; y++) for (let x = 0; x < GRID_W; x++) {
    if (!placementProblem(state.yard, type, x, y)) return true;
  }
  return false;
}

/** Independent options at the current clock and stock. Nothing is reserved here.
 * Even at zero minutes, an unanswered incident, a misplaced rig or an unpowered
 * siren can still change tonight. */
export function duskChoices(state: GameState) {
  const id = today(state);
  const incident = id && !decision(state, id) ? id : null;
  const repair = firstRepair(state);
  const watch = hedgeWork(state);
  const tins = canPrepareRattle(state);
  const siren = scheduleSiren(state) !== null;
  const lamp = canTrySignal(state);
  const tape = canWindTape(state);
  const work = kitchenWork(state);
  const kitchen = work?.canAdvance ? work : null;
  const build = DEVICE_TYPE_IDS.filter(type => affordableCount(state.inventory, type, state.hoursLeft) && hasRoom(state, type));
  if (!hasDaylight(state, 1) && !incident && !repair && !watch && !tins && !siren && !lamp && !tape && !kitchen && !build.length) return null;
  return { incident, repair, watch, tins, siren, lamp, tape, kitchen, build };
}
