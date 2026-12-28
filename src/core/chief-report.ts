import { chiefFall } from './chief-whistle';
import { boltFelled, boltsIn, caseOpened } from './crossbow';
import { crossbowTakenDay, parcelBroken, rackParcels, type Parcel } from './crossbow-search';
import { BOSS_NIGHT } from './data/locations';
import { detectorKeptFromChief } from './dead-channel';
import { sectorOf } from './map';
import { shellsOnChiefReport } from './shell-trail';
import type { GameState, SectorId } from './types';

/** How the report counts the bolts: never found, the three of the case, or the three with one or two of them in him. */
export type ReportBolts = 'none' | 'three' | 'threeOneInHim' | 'threeTwoInHim';

export interface ChiefReport {
  /** The crossbow's seal, broken while he kept the station. Absent when the crossbow never left it: the report is for the detector alone. */
  readonly seal?: number;
  /** The other seals Hugo broke, by number, with what was in them. */
  readonly others: readonly Parcel[];
  /** Counted under the crossbow's seal only: a report without it has no line for them. */
  readonly bolts: ReportBolts;
  /** His motion detector, off the hardware shop's counter and on Hugo's desk before his night was over. */
  readonly detector: boolean;
  /**
   * The 12-gauge shells that left his locker of seized goods while he kept the station; absent when none did. They
   * add a line to a report he writes anyway; they never open one.
   */
  readonly shells?: number;
  /** Where it lies at dawn: where he fell, beside his whistle, or at the gate he left by. */
  readonly sector: SectorId;
}

/**
 * The Chief came on his night for what Hugo holds of his: the crossbow out of its seal, the detector off the hardware
 * shop's counter, or both. Hugo held that night: at its dawn, and through the day after, a report lies in the yard, the
 * twin of Gérard's nailed slip. Nothing is written for what was taken after he was gone.
 */
export function chiefReport(state: GameState): ChiefReport | null {
  const report = state.lastNight;
  const night = BOSS_NIGHT.chief;
  if (!report?.survived || report.night !== night) return null;
  const atDawn = state.phase === 'morning' && state.day === night;
  const nextDay = state.phase === 'day' && state.day === night + 1;
  if (!atDawn && !nextDay) return null;
  const taken = crossbowTakenDay(state);
  const crossbow = taken > 0 && taken <= night;
  const detector = detectorKeptFromChief(state);
  if (!crossbow && !detector) return null;
  const parcels = rackParcels(state.seed);
  const others = parcels.filter((p, index) => p.content !== 'crossbow' && parcelBroken(state, index));
  // The case was never opened: the bolts he never found are still nowhere he knows of.
  // A save from when one bolt felled a neighbour holds only the kill: that one bolt.
  const inHim = boltsIn(state, 'chief') || (boltFelled(state, 'chief') === night ? 1 : 0);
  const bolts: ReportBolts = !caseOpened(state) ? 'none' : inHim >= 2 ? 'threeTwoInHim' : inHim === 1 ? 'threeOneInHim' : 'three';
  const fall = chiefFall(report);
  const shells = shellsOnChiefReport(state);
  return {
    ...(crossbow && { seal: parcels.find(p => p.content === 'crossbow')!.number }),
    others, bolts, detector, ...(shells > 0 && { shells }), sector: fall ? sectorOf(Math.floor(fall.x), Math.floor(fall.y)) : 'portail',
  };
}
