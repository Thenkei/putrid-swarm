import { HOUSE_MAX_HP } from './data/devices';
import { GRID_H, GRID_W, idx, inGrid } from './map';
import { ENEMY_TYPE_IDS, SECTOR_IDS, type Cell, type EnemyTypeId, type NightReport, type SectorId } from './types';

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

/** Each visitor keeps their own trail, even when two doors give way together.
 * Damage is what this entry cost the house, including the final loss on a dry gun. */
export interface CorridorEntry {
  readonly index: number;
  damage: number;
  result: 'inside' | 'shot' | 'dry';
}

export function validCorridor(report: NightReport): boolean {
  const { corridor, tracks } = report;
  if (!tracks || !Array.isArray(corridor) || !corridor.length
    || corridor.length !== tracks.filter(t => t.finish === 'inside').length) return false;
  const seen = new Set<number>();
  let shots = 0, dry = 0, damage = 0;
  for (const entry of corridor) {
    if (!entry || !Number.isInteger(entry.index) || seen.has(entry.index) || tracks[entry.index]?.finish !== 'inside'
      || !Number.isFinite(entry.damage) || entry.damage < 0 || entry.damage > HOUSE_MAX_HP) return false;
    seen.add(entry.index);
    damage += entry.damage;
    if (entry.result === 'shot') {
      // The pump always takes the first in line.
      if (++shots !== seen.size) return false;
    } else if (entry.result === 'dry') {
      if (!entry.damage) return false;
      dry++;
    } else if (entry.result !== 'inside') return false;
  }
  return shots === (report.shellsFired ?? 0) && shots === (report.indoorKills ?? 0)
    && dry === (report.dry ? 1 : 0) && (!report.survived || shots === corridor.length)
    && Math.round(damage) <= report.houseDamage;
}

/** Each impact indexes the same trail used by the dawn report. A survivor can
 * appear twice, first under the blades and then within the blast. */
export interface MopedHit {
  readonly index: number;
  readonly step: number;
  readonly by: 'blades' | 'blast';
  readonly fatal: boolean;
}

export interface MopedPass {
  readonly sector: SectorId;
  readonly hits: readonly MopedHit[];
}

export function mopedTally({ hits }: MopedPass) {
  return { touched: new Set(hits.map(hit => hit.index)).size, down: hits.filter(hit => hit.fatal).length };
}

export function validPass(pass: MopedPass | undefined, tracks: readonly NightTrack[] = []): boolean {
  if (!pass || !SECTOR_IDS.includes(pass.sector) || !Array.isArray(pass.hits) || pass.hits.length > tracks.length * 2) return false;
  const seen = new Map<number, MopedHit>();
  for (const hit of pass.hits) {
    if (!hit || !Number.isInteger(hit.index) || !Number.isInteger(hit.step) || typeof hit.fatal !== 'boolean'
      || (hit.by !== 'blades' && hit.by !== 'blast')) return false;
    const track = tracks[hit.index], prior = seen.get(hit.index);
    if (!track || hit.step < 0 || hit.step >= track.cells.length
      || (prior && (prior.fatal || prior.by !== 'blades' || hit.by !== 'blast' || prior.step > hit.step))
      || (hit.fatal && (track.finish !== 'moped' || hit.step !== track.cells.length - 1))) return false;
    seen.set(hit.index, hit);
  }
  return tracks.every((track, i) => track.finish !== 'moped' || seen.get(i)?.fatal);
}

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

  /** Lookup on a trap sighting or a moped contact. Map insertion order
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
