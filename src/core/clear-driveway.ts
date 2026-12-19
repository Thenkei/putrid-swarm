import { driveThroughYard, wagonPlan, type WagonPlan } from './driveway';
import { sectorOf } from './map';
import { SECTOR_IDS, type Cell, type DeviceInstance, type GameState } from './types';
import { dismantle, isFresh, moveDevice } from './yard';
import { yardForecast, type YardForecast } from './yard-forecast';

/** A broken fence can change paths even for traps well clear of the car. */
export function coverAfterDeparture(state: GameState, plan: WagonPlan, previous?: YardForecast) {
  return yardForecast(driveThroughYard(state.yard, plan.impacts).devices, previous).cover;
}

const breaks = (plan: WagonPlan) => plan.impacts.filter(hit => hit.after.broken).length;

/** The player may leave some hazards for the next move, but never trade
 * one wreck for another or pin a horn that could slide out of the way. */
function safer(before: WagonPlan, after: WagonPlan) {
  const prior = before.impacts;
  if (after.impacts.some(hit => !prior.some(old => old.before.id === hit.before.id &&
    (old.after.broken || !hit.after.broken)))) return false;
  // If several pieces block the exit, each intermediate step must free a
  // tile and the driver must still intend to take the exit once clear.
  return after.impacts.length < prior.length || breaks(after) < breaks(before) ||
    (after.route === 'carefulReverse' && after.frontBlockers.length < before.frontBlockers.length);
}

export function drivewayObstacles(state: GameState) {
  const plan = wagonPlan(state);
  if (!plan.impacts.length) return [];
  // A device under neither rear wheel can still close the forward exit
  // or occupy the only shoulder left to a horn.
  return state.yard.devices.flatMap(device => {
    const hit = plan.impacts.find(impact => impact.before.id === device.id);
    if (!hit && !plan.frontBlockers.includes(device) &&
      !plan.impacts.some(h => h.before.type === 'horn' && Math.abs(h.before.x - device.x) <= 1 &&
        Math.abs(h.before.y - device.y) <= 1)) return [];
    const removed = dismantle(state, device.id);
    if (!removed.ok) return [];
    const next = wagonPlan(removed.value);
    if (!hit && !safer(plan, next)) return [];
    const reason = hit ? hit.after.broken ? 'break' : 'push'
      : next.route !== 'forward' && breaks(next) < breaks(plan) ? 'shoulder' : 'front';
    return [{ device, reason, removed: removed.value, next }];
  }).sort((a, b) => Number(!!a.next.impacts.length) - Number(!!b.next.impacts.length) ||
    Number(!isFresh(a.device, state.day)) - Number(!isFresh(b.device, state.day)) ||
    breaks(a.next) - breaks(b.next) || a.next.impacts.length - b.next.impacts.length || a.device.id - b.device.id);
}

export type DrivewayObstacle = ReturnType<typeof drivewayObstacles>[number];

export interface DrivewayChoice {
  state: GameState;
  plan: WagonPlan;
  target: DeviceInstance | null;
  /** Traps covering each door after the wagon has passed. */
  cover: YardForecast['cover'];
}

// Check nearest spots first so we can stop once three distinct locations
// preserve all coverage and clear the whole route on the original camera.
const nearby = Array.from({ length: 49 }, (_, i) => {
  const dx = i % 7 - 3, dy = Math.floor(i / 7) - 3;
  return { dx, dy, distance: Math.hypot(dx, dy) };
}).filter(p => p.distance > 0).sort((a, b) => a.distance - b.distance);

const separated = (a: Cell, b: Cell) => Math.hypot(a.x - b.x, a.y - b.y) >= 2;

export function drivewayChoices(state: GameState, obstacle: DrivewayObstacle) {
  const { device, removed, next } = obstacle;
  const before = wagonPlan(state);
  const old = yardForecast(state.yard.devices);
  const moves = [];
  const best: Cell[] = [];
  let short: 'no_time' | 'cannot_afford' | null = null;
  for (const { dx, dy, distance } of nearby) {
    const x = device.x + dx, y = device.y + dy;
    const rebuilt = moveDevice(state, device.id, { x, y });
    if (!rebuilt.ok) {
      const code = rebuilt.error.code;
      if (code === 'no_time' || code === 'cannot_afford') { short = code; break; }
      continue;
    }
    const { state: candidate, target } = rebuilt.value;
    const plan = wagonPlan(candidate);
    if (plan.impacts.some(hit => hit.before.id === target.id) || !safer(before, plan)) continue;
    const cover = coverAfterDeparture(candidate, plan, old);
    const losses = SECTOR_IDS.reduce((n, side) => n + Math.max(0, old.cover[side] - cover[side]), 0);
    const changeSide = sectorOf(x, y) !== sectorOf(device.x, device.y);
    moves.push({ state: candidate, plan, target, cover, losses, changeSide, distance });
    if (!plan.impacts.length && !losses && !changeSide && best.every(cell => separated(cell, target))) {
      best.push(target);
      if (best.length === 3) break;
    }
  }
  moves.sort((a, b) => breaks(a.plan) - breaks(b.plan) || a.plan.impacts.length - b.plan.impacts.length ||
    a.losses - b.losses || Number(a.changeSide) - Number(b.changeSide) || a.distance - b.distance);
  const choices: DrivewayChoice[] = [];
  for (const move of moves) {
    // Leave room between the ground markers.
    if (choices.some(c => c.target && !separated(c.target, move.target))) continue;
    choices.push(move);
    if (choices.length === 3) break;
  }
  if (safer(before, next)) choices.push({
    state: removed, plan: next, target: null, cover: coverAfterDeparture(removed, next, old),
  });
  return { before, cover: old.cover, departureCover: coverAfterDeparture(state, before, old), choices, short };
}
