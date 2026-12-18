import { crossedByWagon, wagonPlan, type WagonPlan } from './driveway';
import { sectorOf } from './map';
import { SECTOR_IDS, type Cell, type DeviceInstance, type GameState } from './types';
import { build, dismantle, isFresh } from './yard';
import { yardForecast, type YardForecast } from './yard-forecast';

/** The player may leave some hazards for the next move, but never trade
 * one wreck for another or pin a horn that could slide out of the way. */
function safer(before: WagonPlan, after: WagonPlan) {
  const prior = before.impacts;
  if (after.impacts.some(hit => !prior.some(old => old.before.id === hit.before.id &&
    (old.after.broken || !hit.after.broken)))) return false;
  return after.impacts.length < prior.length ||
    after.impacts.filter(hit => hit.after.broken).length < prior.filter(hit => hit.after.broken).length;
}

export function drivewayObstacles(state: GameState) {
  const plan = wagonPlan(state);
  if (!plan.impacts.length) return [];
  // A device under neither rear wheel can still close the forward exit
  // or occupy the only shoulder left to a horn.
  return state.yard.devices.flatMap(device => {
    const hit = plan.impacts.find(impact => impact.before.id === device.id);
    if (!hit && !crossedByWagon('forward', device.x, device.y) &&
      !plan.impacts.some(h => h.before.type === 'horn' && Math.abs(h.before.x - device.x) <= 1 &&
        Math.abs(h.before.y - device.y) <= 1)) return [];
    const removed = dismantle(state, device.id);
    if (!removed.ok) return [];
    const next = wagonPlan(removed.value);
    if (!hit && !safer(plan, next)) return [];
    const reason = hit ? hit.after.broken ? 'break' : 'push' : next.route === 'forward' ? 'front' : 'shoulder';
    return [{ device, reason, removed: removed.value, next }];
  }).sort((a, b) => a.next.impacts.length - b.next.impacts.length ||
    Number(!isFresh(a.device, state.day)) - Number(!isFresh(b.device, state.day)) || a.device.id - b.device.id);
}

export type DrivewayObstacle = ReturnType<typeof drivewayObstacles>[number];

export interface DrivewayChoice {
  state: GameState;
  plan: WagonPlan;
  target: DeviceInstance | null;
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
  const fresh = isFresh(device, state.day);
  let short: 'no_time' | 'cannot_afford' | null = null;
  for (const { dx, dy, distance } of nearby) {
    const x = device.x + dx, y = device.y + dy;
    const rebuilt = build(removed, device.type, x, y, device.facing);
    if (!rebuilt.ok) {
      const code = rebuilt.error.code;
      if (code === 'no_time' || code === 'cannot_afford') { short = code; break; }
      continue;
    }
    // Keep today's undamaged piece in its original hotkey and undo order.
    // Older pieces pay the normal salvage and rebuild price and get a new ID.
    const target = fresh ? { ...device, x, y } : rebuilt.value.yard.devices.at(-1)!;
    const candidate = fresh ? { ...state, yard: { ...state.yard,
      devices: state.yard.devices.map(d => d.id === device.id ? target : d) } } : rebuilt.value;
    const plan = wagonPlan(candidate);
    if (plan.impacts.some(hit => hit.before.id === target.id) || !safer(before, plan)) continue;
    const { cover } = yardForecast(candidate.yard.devices, old);
    const losses = SECTOR_IDS.reduce((n, side) => n + Math.max(0, old.cover[side] - cover[side]), 0);
    const changeSide = sectorOf(x, y) !== sectorOf(device.x, device.y);
    moves.push({ state: candidate, plan, target, cover, losses, changeSide, distance });
    if (!plan.impacts.length && !losses && !changeSide && best.every(cell => separated(cell, target))) {
      best.push(target);
      if (best.length === 3) break;
    }
  }
  moves.sort((a, b) => a.plan.impacts.length - b.plan.impacts.length ||
    a.losses - b.losses || Number(a.changeSide) - Number(b.changeSide) || a.distance - b.distance);
  const choices: DrivewayChoice[] = [];
  for (const move of moves) {
    // Leave room between the ground markers. The buttons work even on a tiny screen.
    if (choices.some(c => c.target && !separated(c.target, move.target))) continue;
    choices.push(move);
    if (choices.length === 3) break;
  }
  if (safer(before, next)) choices.push({
    state: removed, plan: next, target: null, cover: yardForecast(removed.yard.devices, old).cover,
  });
  return { before, cover: old.cover, choices, short };
}
