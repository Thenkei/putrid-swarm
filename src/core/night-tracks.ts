import { GRID_H, GRID_W, idx, inGrid } from './map';
import { ENEMY_TYPE_IDS, SECTOR_IDS, type Cell, type EnemyTypeId, type SectorId } from './types';

const deaths = ['spikes', 'log', 'barrier', 'bolt', 'moped', 'pack', 'flame'] as const;
export type YardKill = typeof deaths[number];
type Finish = YardKill | 'yard' | 'left' | 'inside';

/** The trace ends at the threshold for intruders. The fight indoors is a separate tally. */
export interface NightTrack {
  readonly sector: SectorId;
  readonly type: EnemyTypeId;
  readonly wave: number;
  readonly cells: readonly number[];
  readonly doors: readonly SectorId[];
  readonly finish: Finish;
}

export interface TraceMark { readonly track: NightTrack; readonly step: number }

type Walker = Cell & { id: number; type: EnemyTypeId };
type Footsteps = Omit<NightTrack, 'cells' | 'doors' | 'finish'> & { cells: number[]; doors: SectorId[]; finish: Finish };

export function trackCell(index: number): Cell {
  return { x: index % GRID_W, y: Math.floor(index / GRID_W) };
}

/** One mark per change of cell, sampled after separation. No extra random rolls,
 * no pathfinding over the (by then very different) yard at dawn. */
export class NightTracks {
  private readonly paths = new Map<number, Footsteps>();

  arrive(e: Walker, sector: SectorId, wave: number) {
    this.paths.set(e.id, { sector, type: e.type, wave, cells: [], doors: [], finish: 'yard' });
    this.step(e);
  }

  step(e: Walker) {
    const path = this.paths.get(e.id);
    if (!path) return;
    const x = Math.floor(e.x), y = Math.floor(e.y);
    const cell = idx(x, y);
    if (path.cells[path.cells.length - 1] !== cell && inGrid(x, y)) path.cells.push(cell);
  }

  doorstep(e: Walker, sector: SectorId) {
    const path = this.paths.get(e.id);
    if (!path || path.doors.includes(sector)) return;
    path.doors.push(sector);
    this.step(e);
  }

  finish(e: Walker, result: Finish) {
    const path = this.paths.get(e.id);
    if (!path) return;
    path.finish = result;
    this.step(e);
  }

  /** Lookup only when a trap has a new best sighting. Map insertion order
   * stays the same when more walkers arrive or the witness leaves. */
  mark(id: number) {
    const path = this.paths.get(id);
    if (!path?.cells.length) return;
    return { index: [...this.paths.keys()].indexOf(id), step: path.cells.length - 1 };
  }

  snapshot(): NightTrack[] {
    return Array.from(this.paths.values(), path => ({ ...path, cells: [...path.cells], doors: [...path.doors] }));
  }
}

/** An unusable insert must never cost someone the rest of the morning. */
export function validTracks(value: unknown): value is NightTrack[] {
  return Array.isArray(value) && value.length > 0 && value.length <= 512 && value.every((t: NightTrack) =>
    t && SECTOR_IDS.includes(t.sector) && ENEMY_TYPE_IDS.includes(t.type)
    && Number.isInteger(t.wave) && t.wave >= 1 && t.wave <= 16
    && Array.isArray(t.cells) && t.cells.length > 0 && t.cells.length <= 4096
    && t.cells.every(i => Number.isInteger(i) && i >= 0 && i < GRID_W * GRID_H)
    && Array.isArray(t.doors) && t.doors.length <= SECTOR_IDS.length && t.doors.every(id => SECTOR_IDS.includes(id))
    && new Set(t.doors).size === t.doors.length
    && (t.finish === 'yard' || t.finish === 'left' || (t.finish === 'inside' && t.doors.length > 0) || deaths.some(d => d === t.finish)));
}
