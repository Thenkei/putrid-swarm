// The desk shows three paths from each hedge. Count coverage on every possible
// walking path, including the ones between the dashed lines.
import { DEVICES, isTrap } from './data/devices';
import { ENEMIES } from './data/enemies';
import { GRID_W, LANES, SPAWN_CELLS, idx, sectorOf } from './map';
import { doorFields, flankScore, FLANK_VARIATION, HornPaths, traceRoute, walkingDoor } from './pathing';
import { SECTOR_IDS, type Cell, type DeviceInstance, type DeviceTypeId, type EnemyTypeId, type SectorId, type YardState } from './types';
import { fenceCells } from './yard';

interface Approach {
  readonly horns: HornPaths;
  readonly routes: Cell[][];
  readonly traffic: Map<number, number>;
  /** Top-left cell of each 2×2 block crossed diagonally. */
  readonly diagonals: Set<number>;
}

interface Paths extends Approach {
  readonly byDoor: Readonly<Record<SectorId, Approach>>;
  readonly fences: ReadonlySet<number>;
}

export interface YardForecast extends Paths {
  readonly cover: Readonly<Record<SectorId, number>>;
}

const empty = (horns: HornPaths): Approach => ({ horns, routes: [], traffic: new Map(), diagonals: new Set() });

function recordPath(path: Approach, route: Cell[], draw: boolean) {
  let prev = route[0]!;
  for (const step of route) {
    const index = idx(step.x, step.y);
    path.traffic.set(index, (path.traffic.get(index) ?? 0) + 1);
    if (step.x !== prev.x && step.y !== prev.y) {
      path.diagonals.add(idx(Math.min(step.x, prev.x), Math.min(step.y, prev.y)));
    }
    prev = step;
  }
  if (draw) path.routes.push(route);
}

const sample = (i: number, length: number) => i === 1 || i === Math.floor(length / 2) || i === length - 2;

function walkingPaths(fences: Set<number>): Paths {
  const fields = doorFields(fences, false);
  const horns = new HornPaths(fences);
  const all = empty(horns);
  const byDoor = { portail: empty(horns), grange: empty(horns), arriere: empty(horns), verger: empty(horns) };
  for (const sector of SECTOR_IDS) {
    const cells = SPAWN_CELLS[sector];
    for (const [i, cell] of cells.entries()) {
      const target = walkingDoor(fields, sector, idx(cell.x, cell.y));
      if (!Number.isFinite(fields[target][idx(cell.x, cell.y)])) continue;
      const route = traceRoute(fields[target], cell, fences);
      recordPath(byDoor[target], route, sample(i, cells.length));
      recordPath(all, route, sample(i, cells.length));
    }
  }
  return { ...all, byDoor, fences };
}

/** A witness knows the hedge and the kind, not which foot will land where.
 * Show initial paths with the yard as it stands, before damage, light and horns. */
export interface Trail {
  sector: SectorId;
  type: EnemyTypeId;
  /** A practice file always starts on the lane, unlike a report from a whole hedge. */
  approach?: 'file';
}

export function approachFrom(yard: YardState, { sector, type, approach }: Trail) {
  const def = ENEMIES[type];
  const fences = fenceCells(yard.devices);
  const breach = def.breaksFences || def.jumps;
  const fields = doorFields(fences, breach);
  const flank = def.flanks ? vulnerableDoors(sector, yard) : null;
  const path = empty(new HornPaths(fences));
  const cells = approach === 'file' ? [LANES[sector][0]!] : SPAWN_CELLS[sector];
  const doors = new Map<SectorId, Cell[]>();
  const shown = new Set<SectorId>();
  for (const [i, cell] of cells.entries()) {
    const start = idx(cell.x, cell.y);
    for (const target of flank ?? [walkingDoor(fields, sector, start)]) {
      if (!Number.isFinite(fields[target][start])) continue;
      const route = traceRoute(fields[target], cell, breach ? undefined : fences);
      if (!doors.has(target)) doors.set(target, route);
      const draw = sample(i, cells.length);
      if (draw) shown.add(target);
      recordPath(path, route, draw);
    }
  }
  // Even an unusual detour from the very edge needs a line on the map.
  for (const [door, route] of doors) if (!shown.has(door)) path.routes.push(route);
  const cover = yard.devices.filter(d => !d.broken && coversRoute(d, path)).length;
  return { ...path, doors: [...doors.keys()], cover };
}

function vulnerableDoors(home: SectorId, yard: YardState) {
  const scored = SECTOR_IDS.map(sector => {
    const traps = yard.devices.filter(d => !d.broken && isTrap(d.type) && sectorOf(d.x, d.y) === sector).length;
    return { sector, score: flankScore(yard.barricades[sector].hp, traps, sector === home) };
  });
  const lowest = Math.min(...scored.map(d => d.score));
  return scored.filter(d => d.score < lowest + FLANK_VARIATION).map(d => d.sector);
}

/** Boards and barriers require direct footfall. Wider traps can also catch a diagonal midway along a step. */
export function routeCoverage({ type, x, y }: Cell & { type: DeviceTypeId }, path: Approach): 'covered' | 'blocked' | 'distant' {
  if (!isTrap(type)) return 'distant';
  if (type === 'barrier' || type === 'spikes') return path.traffic.has(idx(x, y)) ? 'covered' : 'distant';
  const reach = DEVICES[type].reach;
  const field = type === 'horn' ? path.horns.to({ x, y }) : null;
  let blocked = false;
  const near = (cell: number, offset: number) => {
    if (Math.hypot(cell % GRID_W + offset - x, Math.floor(cell / GRID_W) + offset - y) > reach) return false;
    if (!field || Number.isFinite(field[cell])) return true;
    blocked = true;
    return false;
  };
  for (const cell of path.traffic.keys()) if (near(cell, 0)) return 'covered';
  for (const cell of path.diagonals) if (near(cell, 0.5)) return 'covered';
  return blocked ? 'blocked' : 'distant';
}

export function coversRoute(device: Cell & { type: DeviceTypeId }, path: Approach): boolean {
  return routeCoverage(device, path) === 'covered';
}

/** Adding or repairing a trap can change the counts without changing a single route. */
export function yardForecast(devices: readonly DeviceInstance[], previous?: YardForecast): YardForecast {
  const fences = fenceCells(devices);
  const paths = previous && fences.size === previous.fences.size && [...fences].every(cell => previous.fences.has(cell))
    ? previous : walkingPaths(fences);
  const cover = { portail: 0, grange: 0, arriere: 0, verger: 0 };
  for (const device of devices) {
    if (device.broken || !isTrap(device.type)) continue;
    for (const sector of SECTOR_IDS) if (coversRoute(device, paths.byDoor[sector])) cover[sector]++;
  }
  return { ...paths, cover };
}
