// The Chief's motion detector. It waits on the hardware shop's counter in its repair case, a deposit tag tied to it:
// « Motif : s'éteint au bout de dix secondes. Prêt jeudi. » Hugo mends the crack, not the fault, and takes it home
// "until things calm down". It gives its ten seconds once, on the one night a camera goes dark (the orchard's, night 2),
// and it stays on his desk for the rest of the week: the Chief's register says « Repasser. », and his report at the
// dawn of day 7 finds it "at the offender's". Taken from day 3 on, it is taken too late, and the game says so.

import { BOSS_NIGHT, LOCATIONS } from './data/locations';
import { ENTRIES, sectorOf } from './map';
import type { Enemy } from './night';
import { ORCHARD, failingCameraKnown } from './orchard';
import type { GameState, LocationId, SectorId } from './types';
import { spend } from './yard';

/**
 * How long a scan lasts. The deposit tag, the night's page, the notebook and the Chief's report all write « dix
 * secondes » out in full, and the notebook sets it beside the eleven he counted before whistling
 * (`BOSS.chief.whistleEvery`, core/data/enemies.ts): the two numbers are one joke, to be moved together or not at all.
 */
export const SCAN_SECONDS = 10;
export const SCAN_RANGE = 9;
const DETECTOR_SPOT = 'detector';
const DETECTOR_INDEX = LOCATIONS.hardware.spots.findIndex(spot => spot.key === DETECTOR_SPOT);

const FOUND_DAY = 'detector:day';
const SCANNED = 'detector:scanned';
const NEAREST = 'detector:nearest';

export function hasDetector(state: Pick<GameState, 'locations'>): boolean {
  return state.locations.hardware.searched.includes(DETECTOR_INDEX);
}

/** The repair case on the hardware shop's counter, among every lot of the village. */
export const isDetectorSpot = (location: LocationId, key: string): boolean => location === 'hardware' && key === DETECTOR_SPOT;

/** The flags of the run once the case is emptied on `day`. */
export const withDetectorFound = (flags: GameState['flags'], day: number): GameState['flags'] => ({ ...flags, [FOUND_DAY]: day });

/** The day the detector left the counter, 0 while it is still there. A save from before the day was kept reads as day 1. */
export const detectorFoundDay = (state: Pick<GameState, 'locations' | 'flags'>): number =>
  (hasDetector(state) ? state.flags[FOUND_DAY] ?? 1 : 0);

/** On Hugo's desk by the end of `day`. */
export const detectorHeldBy = (state: Pick<GameState, 'locations' | 'flags'>, day: number): boolean => {
  const found = detectorFoundDay(state);
  return found > 0 && found <= day;
};

/** Whether a detector taken on `day` comes after the one outage of the game. */
export const comesTooLate = (day: number): boolean => day > ORCHARD.night;

/**
 * Taken after the only night it could serve: the orchard camera works again and no other ever goes dark. The object
 * is never offered or explained as useful then; it still counts on the Chief's report.
 */
export const detectorLate = (state: Pick<GameState, 'locations' | 'flags'>): boolean => comesTooLate(detectorFoundDay(state));

/**
 * The lead of day 2: Hugo has seen the orchard screen jump and has no detector, so the day remembers where a failing
 * camera is taken in the village, the hardware shop's counter. It names the place, never the object, and it goes once
 * the case is emptied.
 */
export const detectorLead = (state: Pick<GameState, 'day' | 'orchard' | 'flags' | 'locations'>): boolean =>
  failingCameraKnown(state) && !hasDetector(state);

/** A scan was run tonight: settled with the night at dawn. It took a battery, and the notebook will say what it gave. */
export function settleScan(state: GameState, scan?: DetectorScan): GameState {
  const stock = spend(state.inventory, { battery: 1 });
  if (!stock.ok) return state;
  const flags = { ...state.flags, [SCANNED]: 1, ...(scan && { [NEAREST]: scan.closest ?? -1 }) };
  return { ...state, inventory: stock.value, flags };
}

/** A quiet ten seconds is a real observation. Older saves have no observation at all. */
export function detectorReading(state: Pick<GameState, 'flags'>): number | null | undefined {
  const n = state.flags[NEAREST];
  if (!detectorScanned(state) || n === undefined || !Number.isInteger(n) || n < -1 || n > SCAN_RANGE) return undefined;
  return n === -1 ? null : n;
}

export const detectorScanned = (state: Pick<GameState, 'flags'>): boolean => (state.flags[SCANNED] ?? 0) > 0;

/**
 * What the morning after the outage has to say of the detector, for whoever had it on the desk that night: it gave
 * its ten seconds, or it stayed off. Null without it, before the camera went, and in a save from before this was kept.
 */
export function detectorNight(state: Pick<GameState, 'locations' | 'flags' | 'orchard'>): 'used' | 'idle' | null {
  if (state.orchard === 'quiet' || state.flags[FOUND_DAY] === undefined || !hasDetector(state) || detectorLate(state)) return null;
  return detectorScanned(state) ? 'used' : 'idle';
}

/** The baker said how far the Chief counted before whistling, and the detector that stops one short is on the desk. */
export const detectorEcho = (state: Pick<GameState, 'locations' | 'intel'>): boolean => hasDetector(state) && state.intel.includes('chief');

/** Still on Hugo's desk when the Chief came, on his night: what the notebook adds under his arrival, and his report at dawn. */
export const detectorKeptFromChief = (state: Pick<GameState, 'locations' | 'flags'>): boolean => detectorHeldBy(state, BOSS_NIGHT.chief);

/** Static yard information, independent of the contact. Equal distances do
 * not guarantee the trap is on the same side of the door as the movement. */
export function trapDistance(sector: SectorId, trap: { x: number; y: number }): number {
  const door = ENTRIES[sector];
  return Math.round(Math.hypot(trap.x - door.x, trap.y - door.y));
}

/** The instrument stays tuned to its original door even if Hugo changes
 * channels. Keep only the nearest reading, never identities or a head count. */
export class DetectorScan {
  readonly endsAt: number;
  distance: number | null = null;
  closest: number | null = null;

  constructor(readonly sector: SectorId, now: number) {
    this.endsAt = now + SCAN_SECONDS;
  }

  sample(now: number, enemies: Parameters<typeof detectContact>[1]): void {
    if (now >= this.endsAt) {
      this.distance = null;
      return;
    }
    this.distance = detectContact(this.sector, enemies);
    if (this.distance !== null) this.closest = Math.min(this.closest ?? SCAN_RANGE, Math.round(this.distance));
  }
}

/** Distance from the door in yard cells. Contacts outside the failed sector are ignored. */
export function detectContact(sector: SectorId, enemies: readonly Pick<Enemy, 'alive' | 'x' | 'y'>[]): number | null {
  const door = ENTRIES[sector];
  let nearest = Infinity;
  for (const enemy of enemies) {
    if (!enemy.alive || sectorOf(Math.floor(enemy.x), Math.floor(enemy.y)) !== sector) continue;
    nearest = Math.min(nearest, Math.hypot(enemy.x - door.x - 0.5, enemy.y - door.y - 0.5));
  }
  return nearest <= SCAN_RANGE ? nearest : null;
}
