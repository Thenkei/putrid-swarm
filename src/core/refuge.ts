import { SECTOR_IDS, type GameState, type NightReport, type SectorId, type YardState } from './types';

type Flags = GameState['flags'];

/** Permanent marks are earned once at dawn. The actual door HP still belongs entirely to the yard. */
export function markRefuge(flags: Flags, yard: YardState, report: NightReport): Flags {
  const next = { ...flags };
  for (const id of SECTOR_IDS) {
    if (report.barricadeDamage[id] <= 0) continue;
    const key = 'scuffs:' + id;
    next[key] = (flags[key] ?? 0) + 1;
    if (yard.barricades[id].hp === 0) next['breached:' + id] = report.night;
  }
  if (report.houseDamage > 0) next['roof:damage'] = (flags['roof:damage'] ?? 0) + report.houseDamage;
  return next;
}

export function doorWear(flags: Flags, sector: SectorId) {
  return { hits: flags['scuffs:' + sector] ?? 0, breached: !!flags['breached:' + sector] };
}

export function refugeWear(state: GameState) {
  const dawn = state.phase === 'morning' || state.phase === 'held';
  return {
    day: state.day + Number(dawn),
    mud: Math.min(7, state.totals.searches),
    damage: state.flags['roof:damage'] ?? 0,
    flags: state.flags,
  };
}
export type RefugeWear = ReturnType<typeof refugeWear>;
