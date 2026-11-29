import { chiefFall } from './chief-whistle';
import { boltFelled, boltsIn, caseOpened } from './crossbow';
import { crossbowTakenDay, parcelBroken, rackParcels, type Parcel } from './crossbow-search';
import { BOSS_NIGHT } from './data/locations';
import { sectorOf } from './map';
import type { GameState, SectorId } from './types';

/** How the report counts the bolts: never found, the three of the case, or the three with one or two of them in him. */
export type ReportBolts = 'none' | 'three' | 'threeOneInHim' | 'threeTwoInHim';

export interface ChiefReport {
  /** The crossbow's seal, broken while he kept the station. */
  readonly seal: number;
  /** The other seals Hugo broke, by number, with what was in them. */
  readonly others: readonly Parcel[];
  readonly bolts: ReportBolts;
  /** Where it lies at dawn: where he fell, beside his whistle, or at the gate he left by. */
  readonly sector: SectorId;
}

/**
 * The Chief came for the crossbow on his night. Hugo held that night: at its dawn, and through the day after, a report
 * lies in the yard, the twin of Gérard's nailed slip. Nothing is written for a crossbow taken after he was gone.
 */
export function chiefReport(state: GameState): ChiefReport | null {
  const report = state.lastNight;
  const night = BOSS_NIGHT.chief;
  if (!report?.survived || report.night !== night) return null;
  const atDawn = state.phase === 'morning' && state.day === night;
  const nextDay = state.phase === 'day' && state.day === night + 1;
  if (!atDawn && !nextDay) return null;
  const taken = crossbowTakenDay(state);
  if (taken === 0 || taken > night) return null;
  const parcels = rackParcels(state.seed);
  const seal = parcels.find(p => p.content === 'crossbow')!;
  const others = parcels.filter((p, index) => p !== seal && parcelBroken(state, index));
  // The case was never opened: the bolts he never found are still nowhere he knows of.
  // A save from when one bolt felled a neighbour holds only the kill: that one bolt.
  const inHim = boltsIn(state, 'chief') || (boltFelled(state, 'chief') === night ? 1 : 0);
  const bolts: ReportBolts = !caseOpened(state) ? 'none' : inHim >= 2 ? 'threeTwoInHim' : inHim === 1 ? 'threeOneInHim' : 'three';
  const fall = chiefFall(report);
  return { seal: seal.number, others, bolts, sector: fall ? sectorOf(Math.floor(fall.x), Math.floor(fall.y)) : 'portail' };
}
