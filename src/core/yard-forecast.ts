// The desk shows three paths from each hedge. Count coverage on every possible
// walking path, including the ones between the dashed lines.
import { DEVICES, isTrap } from './data/devices';
import { ENTRIES, GRID_W, SPAWN_CELLS, idx } from './map';
import { computeField, traceRoute, walkingDoor } from './pathing';
import { SECTOR_IDS, type Cell, type DeviceInstance, type DeviceTypeId, type SectorId } from './types';
import { fenceCells } from './yard';

interface Approach {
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

const empty = (): Approach => ({ routes: [], traffic: new Map(), diagonals: new Set() });

function walkingPaths(fences: Set<number>): Paths {
  const fields = Object.fromEntries(SECTOR_IDS.map(sector =>
    [sector, computeField(ENTRIES[sector], { blocked: fences })])) as Record<SectorId, Float32Array>;
  const all = empty();
  const byDoor = { portail: empty(), grange: empty(), arriere: empty(), verger: empty() };
  for (const sector of SECTOR_IDS) {
    const cells = SPAWN_CELLS[sector];
    for (const [i, cell] of cells.entries()) {
      const target = walkingDoor(fields, sector, idx(cell.x, cell.y));
      if (!Number.isFinite(fields[target][idx(cell.x, cell.y)])) continue;
      const route = traceRoute(fields[target], cell, fences);
      const approach = byDoor[target];
      let previous = cell;
      for (const step of route) {
        const index = idx(step.x, step.y);
        approach.traffic.set(index, (approach.traffic.get(index) ?? 0) + 1);
        all.traffic.set(index, (all.traffic.get(index) ?? 0) + 1);
        if (step.x !== previous.x && step.y !== previous.y) {
          const corner = idx(Math.min(step.x, previous.x), Math.min(step.y, previous.y));
          approach.diagonals.add(corner);
          all.diagonals.add(corner);
        }
        previous = step;
      }
      if (i === 1 || i === Math.floor(cells.length / 2) || i === cells.length - 2) {
        approach.routes.push(route);
        all.routes.push(route);
      }
    }
  }
  return { ...all, byDoor, fences };
}

/** A raised barrier blocks only its own cell. A trap can also catch a diagonal midway along the step. */
export function coversRoute({ type, x, y }: Cell & { type: DeviceTypeId }, path: Approach): boolean {
  if (!isTrap(type)) return false;
  if (type === 'barrier') return path.traffic.has(idx(x, y));
  const reach = DEVICES[type].reach;
  const near = (cell: number, offset: number) =>
    Math.hypot(cell % GRID_W + offset - x, Math.floor(cell / GRID_W) + offset - y) <= reach;
  for (const cell of path.traffic.keys()) if (near(cell, 0)) return true;
  for (const cell of path.diagonals) if (near(cell, 0.5)) return true;
  return false;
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
