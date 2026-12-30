// Campaign state machine: day (home ⇄ outings) → night → morning → next day, until the house is lost or the seventh night held.
// Every transition is a pure function; scenes never mutate GameState.

import { BARRICADE, HOUSE_MAX_HP } from './data/devices';
import { camperBatteryDue, mechanicAtBench } from './mechanic-hours';
import { mechanicAskedRound, mechanicMissesMoped, recordMechanicGift, recordMechanicSearch, recordMopedAskedRound, recordMopedAtDoor, recordMopedMissed } from './mechanic-invoice';
import { BOSS_NIGHT, CONCEAL_HOURS, COVER_FIND_CHANCE, DAILY_LOOT_CHANCE, DAY_HOURS, HARDWARE_SPRING_BIN, LOCATIONS, SEARCH_HOURS, SPRING_RECEIPT_OFFER, type LocationDef, type SearchSpot } from './data/locations';
import { GARAGE_WORKBENCH, VICE_ATTEMPT_DAY, hasViceLeftovers, isGarageVice, openViceOnReturn } from './garage-vice';
import { LAST_NIGHT } from './data/waves';
import { owedDawn } from './dawn-due';
import { signToday } from './day-signs';
import { markRefuge } from './refuge';
import type { NightSim } from './night';
import { NO_STOCK, rollAmbush, rollDispute, walkAway, type Resolution } from './encounters';
import { ORCHARD, awaitsOrchard, isFate, type Ending } from './orchard';
import { chapterWaiting, dawnOf, openChapters, type ChapterId } from './chapters';
import { SHED, awaitsShed, isShedFate, shedInYard, type ShedResult } from './shed';
import { QUIET_RADIO, aftermathOf, awaitsRadio, offRoad, rivalOf, stockAfter, type RadioResult } from './radio';
import { acquaintance } from './encounters';
import { createRng, type Rng } from './rng';
import { spotRevealed } from './planque';
import { FAILED_ATTEMPT_NOISE, makeNoise, searchesLostToNoise } from './street-noise';
import { hasSlipped, lootFor, recordSlip, type Finish } from './finish';
import { markEpic, unloadMoped } from './epics';
import type { Cost, DeviceInstance, GameState, Inventory, LocationId, LocationProgress, NeighborId, NightReport, Outing, OutingMark, ResourceId, Result } from './types';
import { LOCATION_IDS, RESOURCE_IDS, err, ok } from './types';
import { DEVICES } from './data/devices';
import { gain } from './yard';
import { SHELLS, afterFiring, withGunFired, withShellsFound, withShellsTaken } from './shells';
import { passDriveway } from './driveway';
import { withLetterUnderDoor } from './registered-letter';
import { isDetectorSpot, withDetectorFound } from './dead-channel';
import { withRattleNight } from './rattle';

export type DayError =
  | { readonly code: 'wrong_phase' }
  | { readonly code: 'not_home' }
  | { readonly code: 'not_there' }
  | { readonly code: 'locked'; readonly unlockDay: number }
  | { readonly code: 'no_time'; readonly needed: number }
  | { readonly code: 'already_searched' }
  | { readonly code: 'unknown_spot' }
  | { readonly code: 'escorted_out' }
  /** Someone claims this spot: it is settled with them, not rummaged behind their back. */
  | { readonly code: 'disputed' }
  /** A wager, scuffle or unfinished visit to the shed takes priority. */
  | { readonly code: 'busy' }
  | { readonly code: 'not_on_road' }
  /** The road home is barred: that comes first. */
  | { readonly code: 'encounter_pending' };

const STARTING_INVENTORY: Inventory = { wood: 10, scrap: 5, springs: 2, wire: 3, battery: 1 };

/**
 * What is already in place when the smoke clears, so the first night teaches by example:
 * a palisade across the drive with one gap and automatic stakes in it, a log hung over the
 * front step to drop by hand on whatever got through, and stakes on the straight barn track
 * before the final turn toward the door.
 */
const STARTING_DEVICES: readonly Omit<DeviceInstance, 'id' | 'hp' | 'broken' | 'facing'>[] = [
  { type: 'spikes', x: 10, y: 16 },
  ...[6, 7, 8, 9, 11, 12, 13, 14].map((x) => ({ type: 'fence', x, y: 16 }) as const),
  { type: 'log', x: 10, y: 14 },
  { type: 'spikes', x: 18, y: 11 },
];

import { beginWeek } from './week';

/** Live campaigns get a saved schedule. Bare games remain useful for legacy saves and balance comparisons. */
export const newCampaign = (seed: number) => beginWeek(newGame(seed));

export function newGame(seed: number): GameState {
  const emptyProgress: LocationProgress = { searched: [], looted: [], covered: [], lootCheckedDay: null, visits: 0 };
  const locations = Object.fromEntries(LOCATION_IDS.map((id) => [id, emptyProgress])) as Record<LocationId, LocationProgress>;
  const devices = STARTING_DEVICES.map((d, i) => ({ ...d, id: i + 1, facing: 0 as const, hp: DEVICES[d.type].maxHp, broken: false }));
  const barricade = { hp: BARRICADE.maxHp[0], level: 0 } as const;
  return {
    version: 1,
    seed,
    rng: seed >>> 0,
    day: 1,
    phase: 'day',
    hoursLeft: DAY_HOURS,
    where: 'home',
    inventory: STARTING_INVENTORY,
    shells: SHELLS.start,
    outing: null,
    encounter: null,
    people: {},
    yard: {
      devices,
      nextDeviceId: devices.length + 1,
      barricades: { portail: barricade, grange: barricade, arriere: barricade, verger: barricade },
      houseHp: HOUSE_MAX_HP,
      decals: [],
    },
    locations,
    springReceipt: 'none',
    flags: {},
    journal: [],
    lastNight: null,
    orchard: 'quiet',
    shed: 'quiet',
    intel: [],
    radio: QUIET_RADIO,
    fate: null,
    totals: { kills: 0, triggers: 0, searches: 0 },
  };
}

// ───────────────────────────── Neighbours ─────────────────────────────

export type NeighborStatus = 'alive' | 'gone';

/** Neighbours are met alive up to the day of their night; afterwards their place stands empty. */
export const neighborStatus = (id: NeighborId, day: number): NeighborStatus => (day <= BOSS_NIGHT[id] ? 'alive' : 'gone');

export const bossOfNight = (night: number): NeighborId | null =>
  (Object.entries(BOSS_NIGHT).find(([, n]) => n === night)?.[0] as NeighborId | undefined) ?? null;

/** Kept once a neighbour has been stopped in the yard: what he dropped lies where he fell for the rest of the week. */
const stoppedFlag = (id: NeighborId): string => `stopped.${id}`;

/** The flags after `report`: whether the neighbour due that night was stopped is decided by that night alone, replayed or not. */
function withNeighborStopped(flags: GameState['flags'], report: NightReport): GameState['flags'] {
  const due = bossOfNight(report.night);
  if (!due) return flags;
  const { [stoppedFlag(due)]: _before, ...others } = flags;
  return report.bossDefeated === due ? { ...others, [stoppedFlag(due)]: 1 } : others;
}

/** The neighbours stopped in the yard so far. A campaign saved before this was kept only knows of last night's. */
export const neighborsStopped = (state: Pick<GameState, 'flags' | 'lastNight'>): NeighborId[] =>
  (Object.keys(BOSS_NIGHT) as NeighborId[]).filter((id) => state.flags[stoppedFlag(id)] === 1 || state.lastNight?.bossDefeated === id);

// ───────────────────────────── Outings ─────────────────────────────

export const isUnlocked = (location: LocationDef, day: number): boolean => day >= location.unlockDay;

/** A trip is only allowed if the drive back still fits in the daylight. */
export const roundTripHours = (location: LocationDef): number => location.travelHours * 2;

/** A neighbour found at home on arrival: a word, sometimes a present, sometimes a lecture. */
export interface NeighborMeeting {
  readonly neighbor: NeighborId;
  /** Which line to show: first meeting of the day or a later one. */
  readonly first: boolean;
  readonly gift: Cost;
  readonly hoursLost: number;
  /** This meeting's rank among the day's meetings with that neighbour, from 1. */
  readonly visit: number;
  /** Gérard has just noticed the empty place where his moped stood. Said once. */
  readonly missesMoped?: true;
  /** A later day than the one he told it: Gérard says where he has asked about it. Said once. */
  readonly askedRound?: true;
}

export interface TravelOutcome {
  readonly state: GameState;
  readonly meeting: NeighborMeeting | null;
}

const flagKey = (kind: string, id: string, day: number): string => `${kind}:${id}:${day}`;
/** Counts the paid searches of the current visit to a place: the Chief's allowance is read from it. */
export const visitKeyFor = (state: GameState, id: LocationId): string => `${flagKey('searches', id, state.day)}:${state.locations[id].visits}`;

/**
 * Daylight lost on the spot, over and above what a search costs (feeling one's way round a circuit board).
 * It never takes the drive home: once only that is left, there is nothing more to lose.
 */
export function loseDaylight(state: GameState, minutes: number): GameState {
  if (minutes <= 0 || state.where === 'home' || state.where === 'road') return state;
  const floor = Math.min(state.hoursLeft, LOCATIONS[state.where].travelHours);
  const hoursLeft = Math.max(floor, state.hoursLeft - minutes / 60);
  return hoursLeft === state.hoursLeft ? state : { ...state, hoursLeft };
}

/** Names the next paid search at the current location; it changes after every attempt, retries included. */
export function searchAttemptKey(state: GameState): string {
  if (state.where === 'home' || state.where === 'road') return '';
  const visitKey = visitKeyFor(state, state.where);
  return `${visitKey}:${state.flags[visitKey] ?? 0}`;
}

/** The mower's first guided tour each day uses a quarter hour, up to the time available before the return drive. */
function greetingHours(state: GameState, location: LocationDef): number {
  if (location.neighbor !== 'mower' || neighborStatus('mower', state.day) === 'gone' || state.flags[flagKey('met', 'mower', state.day)]) return 0;
  return Math.min(0.25, Math.max(0, state.hoursLeft - roundTripHours(location)));
}

export function visitSearchLimit(location: LocationDef, day: number): number {
  return location.neighbor === 'chief' && neighborStatus('chief', day) === 'alive' ? CHIEF_SEARCH_LIMIT : Infinity;
}

export function remainingSearches(state: GameState, location: LocationDef): number {
  const { searched } = state.locations[location.id];
  return location.spots.filter((spot, index) => spotRevealed(state, spot) && !searched.includes(index)).length;
}

/** Searches the chief still allows on this visit; Infinity where nobody counts them. */
export function chiefAllowance(state: GameState, location: LocationDef): number {
  return visitSearchLimit(location, state.day) - (state.flags[visitKeyFor(state, location.id)] ?? 0);
}

/**
 * Searches this visit can still pay for: the chief's allowance or the lots left, whichever runs out
 * first, less one for every `NOISE_PER_LOST_SEARCH` the street has heard.
 */
export function visitSearchesLeft(state: GameState, location: LocationDef): number {
  const allowed = Math.min(chiefAllowance(state, location), remainingSearches(state, location));
  return Math.max(0, allowed - searchesLostToNoise(state, location.id));
}

/** What ends searching on this visit: the chief walking the player out, or lots left that are now too loud to reach. */
export type SearchStop = 'escorted' | 'noise';

/** Null while this visit can still search, or when the place is simply emptied. */
export function searchStop(state: GameState, location: LocationDef): SearchStop | null {
  if (chiefAllowance(state, location) <= 0) return 'escorted';
  return visitSearchesLeft(state, location) === 0 && remainingSearches(state, location) > 0 ? 'noise' : null;
}

/** A paid second attempt spends the allowance even when Hugo puts its contents back. */
export function noticeChiefEscort(state: GameState): GameState {
  if (state.where !== 'police' || state.phase !== 'day' || searchStop(state, LOCATIONS.police) !== 'escorted') return state;
  const visit = state.locations.police.visits;
  if (state.flags['chief:escortedVisit'] === visit) return state;
  return { ...state, flags: { ...state.flags, 'chief:escortedVisit': visit } };
}

/** Known opportunities before the trip. Never roll looting, encounters or actual yields
 * for a forecast. A receipt is a pickup, not another search of the emptied bin. */
export function visitBudget(state: GameState, location: LocationDef, requested = Infinity) {
  const available = state.hoursLeft - roundTripHours(location) - greetingHours(state, location);
  const reachable = available >= -1e-9;
  const arrival = openViceOnReturn(state, location.id);
  const progress = state.locations[location.id];
  const freeVice = reachable && hasViceLeftovers(arrival, location.id, GARAGE_WORKBENCH)
    && !progress.searched.includes(GARAGE_WORKBENCH);
  const receipt = reachable && location.id === 'hardware' && state.springReceipt === 'left'
    && progress.looted.includes(HARDWARE_SPRING_BIN);
  const remaining = remainingSearches(state, location) - Number(freeVice);
  const limit = Math.max(0, Math.min(Math.floor((available + 1e-9) / SEARCH_HOURS), remaining, visitSearchLimit(location, state.day)));
  const paid = Math.min(limit, Math.max(0, Math.floor(requested)));
  const hoursAfterReturn = Math.max(0, available - paid * SEARCH_HOURS);
  const spots = location.spots.filter((spot, index) => paid > 0 && spotRevealed(state, spot)
    && !progress.searched.includes(index) && !(freeVice && index === GARAGE_WORKBENCH));
  const pickup = freeVice ? 'springs' : receipt ? 'wire' : null;
  return { limit, paid, hoursAfterReturn, spots, pickup } as const;
}

/** What fits before the return time chosen on the map, even on a different road.
 * Only known travel and greeting costs count. Never roll a meeting for a preview. */
export function routeBudget(state: GameState, id: LocationId, yardMinutes?: number) {
  const { limit, pickup, hoursAfterReturn } = visitBudget(state, LOCATIONS[id], 0);
  const spare = daylightMinutes(hoursAfterReturn) - (yardMinutes ?? 0);
  const paid = Math.min(limit, Math.max(0, Math.floor(spare / (SEARCH_HOURS * 60))));
  return { searches: paid + Number(pickup === 'springs'), late: spare < 0, earliest: hoursAfterReturn };
}

/** The opened vice still counts as a search. Lifting a receipt does not. */
export function planVisit(state: GameState, location: LocationDef): { searches: number; hoursAfterReturn: number } {
  const { paid, pickup, hoursAfterReturn } = visitBudget(state, location);
  return { searches: paid + Number(pickup === 'springs'), hoursAfterReturn };
}

/** A chosen return time is advisory. Unplanned stops and search costs never change it. */
export function returnMargin(state: GameState, hoursLeft = state.hoursLeft): number | null {
  const target = state.outing?.yardMinutes;
  if (target === undefined || state.where === 'home' || state.where === 'road') return null;
  return daylightMinutes(hoursLeft - LOCATIONS[state.where].travelHours) - target;
}

/**
 * Lots the player can still cover on this visit. Covering is not a search: it is silent, it does not
 * count against the Chief's allowance, and neither search stop (`searchStop`) closes it, so a visit
 * that the street or the Chief has ended can still protect what it leaves behind. Only daylight, a
 * dispute in progress and the one-cover-at-a-time rule limit it.
 */
export function concealableSpots(state: GameState): readonly number[] {
  const { where, outing, encounter } = state;
  if (state.phase !== 'day' || where === 'home' || where === 'road' || outing?.to !== where) return [];
  const location = LOCATIONS[where];
  if (state.hoursLeft + 1e-9 < CONCEAL_HOURS + location.travelHours) return [];
  if (encounter?.kind === 'dispute' && encounter.stage !== 'open' && encounter.stage !== 'refused') return [];
  const { covered, searched } = state.locations[where];
  if (covered.some((index) => !searched.includes(index))) return [];
  return location.spots.flatMap((spot, index) => {
    const claimed = encounter?.kind === 'dispute' && encounter.spot === index;
    const open = !spot.requiresDirectory && Object.keys(spot.loot).length > 0 && !searched.includes(index);
    return open && !claimed && !hasViceLeftovers(state, where, index) ? [index] : [];
  });
}

/** Cover one remaining lot, keeping enough daylight to drive home. */
export function concealSpot(state: GameState, index: number): GameState {
  const id = state.outing?.to;
  if (!id || !concealableSpots(state).includes(index)) return state;
  const progress = state.locations[id];
  return {
    ...state,
    hoursLeft: state.hoursLeft - CONCEAL_HOURS,
    locations: { ...state.locations, [id]: { ...progress, covered: [...progress.covered, index] } },
  };
}

/** A resident keeps watch until their night. The clock starts on the first successful search. */
function daysUnwatched(state: GameState, location: LocationDef): number {
  const { lootCheckedDay } = state.locations[location.id];
  const guardedThrough = location.neighbor ? BOSS_NIGHT[location.neighbor] : 0;
  return lootCheckedDay === null ? 0 : Math.max(0, state.day - Math.max(lootCheckedDay, guardedThrough));
}

/** Only one ribbon can still be tied here. Torn ones remain on the painting, never on the itinerary.
 * Hugo remembers where to look, not what the next visit will roll. */
export function knownStash(state: GameState, id: LocationId) {
  const { covered, searched } = state.locations[id];
  const index = covered.find(i => !searched.includes(i));
  if (index === undefined) return null;
  const place = LOCATIONS[id];
  const spot = place.spots[index];
  if (!spot || !spotRevealed(state, spot)) return null;
  return { index, spot, unwatched: daysUnwatched(state, place) > 0 };
}

/** Discover at most one missing lot per visit. */
function rollLooting(state: GameState, location: LocationDef, rng: Rng): number | undefined {
  const { searched, covered } = state.locations[location.id];
  const daysExposed = daysUnwatched(state, location);
  if (daysExposed <= 0) return;
  // Equipment puzzles such as the crossbow case have no material lot to steal.
  const lots = location.spots.flatMap((spot, index) => {
    const unattended = !spot.requiresDirectory && !hasViceLeftovers(state, location.id, index);
    return unattended && Object.keys(spot.loot).length > 0 && !searched.includes(index) ? [index] : [];
  });
  if (lots.length === 0 || !rng.chance(1 - (1 - DAILY_LOOT_CHANCE) ** daysExposed)) return;
  const leavesReceipt = location.id === 'hardware' && state.springReceipt === 'none'
    && lots.includes(HARDWARE_SPRING_BIN) && !covered.includes(HARDWARE_SPRING_BIN);
  const target = rng.pick(leavesReceipt ? [HARDWARE_SPRING_BIN] : lots);
  return !covered.includes(target) || rng.chance(COVER_FIND_CHANCE) ? target : undefined;
}

export function travelTo(state: GameState, id: LocationId, yardMinutes?: number, departureHours = state.hoursLeft): Result<TravelOutcome, DayError> {
  if (state.phase !== 'day') return err({ code: 'wrong_phase' });
  if (state.where !== 'home') return err({ code: 'not_home' });
  if (shedInYard(state)) return err({ code: 'busy' });
  const location = LOCATIONS[id];
  if (!isUnlocked(location, state.day)) return err({ code: 'locked', unlockDay: location.unlockDay });
  const needed = roundTripHours(location);
  if (state.hoursLeft + 1e-9 < needed) return err({ code: 'no_time', needed });

  const progress = state.locations[id];
  const rng = createRng(state.rng);
  const { outbound, ...arrival } = passDriveway(openViceOnReturn(state, id));
  const looted = rollLooting(arrival, location, rng);
  // Every approach, including the farm track, reaches the same shutter. The
  // visit is rolled once. Reloading here must not cost a second drive or gift.
  const shutter = id === 'garage' && camperBatteryDue(state);
  const outing: Outing = {
    to: id, trunk: NO_STOCK, parted: NO_STOCK, major: false, marks: [], quiet: !shutter,
    ...(shutter && { shutter: { visit: 0, gift: {} } }),
    ...(yardMinutes !== undefined && { yardMinutes }),
  };
  const visit = { ...progress, visits: progress.visits + 1, lootCheckedDay: progress.lootCheckedDay === null ? null : state.day };
  let next: GameState = {
    ...arrival,
    flags: { ...arrival.flags, 'yard.departedMinutes': clockMinutes(departureHours) },
    where: id,
    hoursLeft: state.hoursLeft - location.travelHours,
    outing,
    encounter: null,
    locations: { ...state.locations, [id]: visit },
  };

  if (looted !== undefined) {
    const lootNotice = (state.flags['looting'] ?? 0) + 1;
    return ok({
      state: {
        ...next,
        rng: rng.state(),
        flags: { ...next.flags, looting: lootNotice },
        outing: { ...outing, lootNotice },
        locations: { ...next.locations, [id]: { ...visit, searched: [...visit.searched, looted], looted: [...visit.looted, looted] } },
        springReceipt: id === 'hardware' && looted === HARDWARE_SPRING_BIN && next.springReceipt === 'none' ? 'left' : next.springReceipt,
      },
      meeting: null,
    });
  }

  let meeting: NeighborMeeting | null = null;
  const neighbor = location.neighbor;
  const neighborAlive = neighbor !== null && neighborStatus(neighbor, state.day) === 'alive';
  // Gérard is out with the tow truck all afternoon: nobody at the bench to meet, to hand a part over or to count.
  const neighborIn = neighborAlive && (neighbor !== 'mechanic' || mechanicAtBench(next));
  if (neighbor && neighborIn) {
    const key = flagKey('met', neighbor, state.day);
    const first = !next.flags[key];
    const visit = (next.flags[key] ?? 0) + 1;
    let gift: Cost = {};
    let missesMoped = false;
    let askedRound = false;
    const hoursLost = greetingHours(state, location);
    if (first) {
      switch (neighbor) {
        case 'mechanic':
          gift = rng.chance(0.5) ? { springs: 1 } : { scrap: 2 };
          missesMoped = mechanicMissesMoped(next);
          askedRound = mechanicAskedRound(next);
          if (missesMoped) next = { ...next, flags: recordMopedMissed(next.flags, next.day) };
          if (askedRound) next = { ...next, flags: recordMopedAskedRound(next.flags) };
          next = { ...next, flags: recordMechanicGift(next.flags, gift) };
          break;
        case 'mail':
          gift = { [rng.pick(RESOURCE_IDS)]: 2 } as Cost;
          break;
        case 'mayor':
          gift = { wood: 2 };
          break;
        case 'chief':
          break;
      }
    }
    const greeting = { visit, gift, ...(missesMoped && { missesMoped: true as const }), ...(askedRound && { askedRound: true as const }) };
    next = {
      ...next,
      outing: next.outing && {
        ...next.outing, trunk: gain(next.outing.trunk, gift), quiet: false,
        ...(shutter && { shutter: greeting }),
      },
      hoursLeft: next.hoursLeft - hoursLost,
      // Counts the day's meetings. Earlier saves stopped at 1, which still reads as met.
      flags: { ...next.flags, [key]: visit },
    };
    meeting = { neighbor, first, hoursLost, ...greeting };
  }

  // Where nobody minds the place any more, somebody else may have had the same idea. Gérard on the road still minds his.
  const dispute = rollDispute(next, location, neighborAlive, rng, offRoad(next));
  next = { ...next, rng: rng.state() };
  if (dispute && next.outing) next = { ...next, encounter: dispute.encounter, flags: dispute.flags, outing: { ...next.outing, major: true, quiet: false } };
  return ok({ state: next, meeting });
}

/** The wire was left in plain sight, so collecting it takes no daylight. */
export function takeSpringReceipt(state: GameState): GameState {
  const { outing } = state;
  if (state.phase !== 'day' || state.where !== 'hardware' || outing?.to !== 'hardware' || state.springReceipt !== 'left') return state;
  return { ...state, springReceipt: 'held', outing: { ...outing, trunk: gain(outing.trunk, SPRING_RECEIPT_OFFER) } };
}

export interface SearchOutcome {
  readonly state: GameState;
  readonly loot: Cost;
  /** Shotgun shells found with it, if the spot holds any. */
  readonly shells?: number;
}

/** While the chief still keeps order, he walks you out after two rummages per visit. */
export const CHIEF_SEARCH_LIMIT = 2;

/** Immutable outcomes of one eligible attempt, all based on the same daylight payment. */
export interface SearchAttempt {
  readonly paid: GameState;
  /** A miss is heard in the street (see core/street-noise.ts). */
  readonly failure: GameState;
  /** The usual roll: what a headless caller, or a puzzle that cannot be done well or badly, gets. */
  readonly success: SearchOutcome;
  /** An earlier attempt at this spot failed during the current visit (see core/finish.ts). */
  readonly slipped: boolean;
  /** Use the clock at collection if the puzzle spent extra daylight. Every finish leaves the same RNG state behind. */
  readonly graded: (finish: Finish, portion?: 'oneBox', hoursLeft?: number) => SearchOutcome;
}

/** Eligibility and price only. Showing the way out of a failed attempt never deals the next one. */
export function searchTerms(state: GameState, spotIndex: number): Result<{
  location: LocationDef; spot: SearchSpot; progress: LocationProgress; outing: Outing; opened: boolean; searchHours: number;
}, DayError> {
  if (state.phase !== 'day') return err({ code: 'wrong_phase' });
  if (state.where === 'home' || state.where === 'road') return err({ code: 'not_there' });
  const location = LOCATIONS[state.where];
  const spot = location.spots[spotIndex];
  if (!spot || !spotRevealed(state, spot)) return err({ code: 'unknown_spot' });
  const progress = state.locations[location.id];
  if (progress.searched.includes(spotIndex)) return err({ code: 'already_searched' });
  const { encounter, outing } = state;
  if (!outing) return err({ code: 'not_there' });
  if (encounter?.kind === 'dispute') {
    if (encounter.stage === 'game' || encounter.stage === 'price' || encounter.stage === 'fight') return err({ code: 'busy' });
    if (encounter.spot === spotIndex) return err({ code: 'disputed' });
  }
  // The drive home must still fit after the search.
  const opened = hasViceLeftovers(state, location.id, spotIndex);
  const searchHours = opened ? 0 : SEARCH_HOURS;
  const needed = searchHours + location.travelHours;
  if (state.hoursLeft + 1e-9 < needed) return err({ code: 'no_time', needed });

  if (visitSearchesLeft(state, location) === 0) return err({ code: 'escorted_out' });
  return ok({ location, spot, progress, outing, opened, searchHours });
}

export function prepareSearch(state: GameState, spotIndex: number): Result<SearchAttempt, DayError> {
  const terms = searchTerms(state, spotIndex);
  if (!terms.ok) return terms;
  const { location, spot, progress, outing, opened, searchHours } = terms.value;
  const visitKey = visitKeyFor(state, location.id);
  const searchesThisVisit = state.flags[visitKey] ?? 0;

  // Rolled once whatever the finish, so the campaign RNG advances the same way for all of them.
  const rng = createRng(state.rng);
  const rolls: { id: ResourceId; range: readonly [number, number]; roll: number }[] = [];
  for (const id of RESOURCE_IDS) {
    if (opened && id === 'battery') continue;
    const range = spot.loot[id];
    if (range) rolls.push({ id, range, roll: rng.int(range[0], range[1]) });
  }
  // Rolled after the rest, so a spot without shells draws exactly what it always drew.
  const shellRoll = spot.shells ? { range: spot.shells, roll: rng.int(spot.shells[0], spot.shells[1]) } : null;
  const rngAfter = rng.state();
  const paid: GameState = {
    ...state,
    hoursLeft: state.hoursLeft - searchHours,
    flags: {
      ...state.flags,
      [visitKey]: searchesThisVisit + 1,
      ...(!opened && isGarageVice(location.id, spotIndex) ? { [VICE_ATTEMPT_DAY]: state.day } : {}),
    },
  };
  const failed = recordSlip(makeNoise(paid, FAILED_ATTEMPT_NOISE), location.id, spotIndex);
  const graded = (finish: Finish, portion?: 'oneBox', hoursLeft = paid.hoursLeft): SearchOutcome => {
    // Taking a single box closes the spot. Split each resource after grading,
    // including the shells that the Chief will enter into his ledger.
    const share = (n: number) => portion === 'oneBox' && spot.splitLot ? Math.floor(n / 2) : n;
    const loot: Partial<Record<ResourceId, number>> = {};
    for (const { id, range, roll } of rolls) {
      loot[id] = share(lootFor(finish, range, roll));
    }
    const shells = shellRoll ? share(lootFor(finish, shellRoll.range, shellRoll.roll)) : 0;
    // Shells leave a trace where they are taken: Hugo's own line in the sales book, the Chief's count (core/shells.ts).
    const flags = withShellsTaken(paid.flags, location.id, state.day, progress.visits, shells);
    return {
      loot,
      ...(shells > 0 && { shells }),
      state: {
        ...paid,
        hoursLeft,
        rng: rngAfter,
        // What leaves Gérard's shelves while he is at his bench goes on his bill: the hour is the one the lot is taken at.
        // Gérard counts the shells of his locker one by one, and names them.
        flags: location.neighbor === 'mechanic' ? recordMechanicSearch(flags, state.day, hoursLeft, shells)
          // The Chief's detector leaves the counter: the day is kept, for what the week makes of it (core/dead-channel.ts).
          : isDetectorSpot(location.id, spot.key) ? withDetectorFound(flags, state.day) : flags,
        outing: { ...outing, trunk: gain(outing.trunk, loot), ...(shells > 0 && { shells: (outing.shells ?? 0) + shells }) },
        locations: {
          ...state.locations,
          [location.id]: { ...progress, searched: [...progress.searched, spotIndex], covered: progress.covered.filter((index) => index !== spotIndex), lootCheckedDay: state.day },
        },
        totals: { ...state.totals, searches: state.totals.searches + 1 },
      },
    };
  };
  return ok({
    paid,
    failure: spot.fatalMiss ? { ...failed, phase: 'lost', fate: spot.fatalMiss, outing: null, encounter: null } : failed,
    success: graded('plain'),
    slipped: hasSlipped(state, location.id, spotIndex),
    graded,
  });
}

/** Resolve a successful search in one step for headless campaign callers. */
export function searchSpot(state: GameState, spotIndex: number): Result<SearchOutcome, DayError> {
  const attempt = prepareSearch(state, spotIndex);
  return attempt.ok ? ok(attempt.value.success) : attempt;
}

export interface Departure {
  readonly state: GameState;
  /** How a dispute left unsettled ended when the break drove off. */
  readonly forfeit: Resolution | null;
}

/**
 * Leaves a location for the road home. The load is not safe yet: this is where a group may
 * bar the way, and the refuge is only reached through `arriveHome`.
 */
export function leaveLocation(state: GameState): Result<Departure, DayError> {
  if (state.phase !== 'day') return err({ code: 'wrong_phase' });
  if (state.where === 'home' || state.where === 'road') return err({ code: 'not_there' });
  const location = LOCATIONS[state.where];

  let next = state;
  let forfeit: Resolution | null = null;
  if (next.encounter) {
    const settled = walkAway(next);
    if (!settled.ok) return err({ code: 'busy' });
    next = settled.value.state;
    forfeit = settled.value.resolution;
    const change = forfeit?.standing;
    if (next.outing && change && change.before !== change.after && forfeit?.outcome === 'conceded') {
      next = { ...next, outing: { ...next.outing, returnFavor: change } };
    }
  }

  next = { ...next, where: 'road', hoursLeft: Math.max(0, next.hoursLeft - location.travelHours) };
  const rng = createRng(next.rng);
  const ambush = rollAmbush(next, rng, offRoad(next));
  next = { ...next, rng: rng.state() };
  if (ambush && next.outing) next = { ...next, encounter: ambush.encounter, flags: ambush.flags, outing: { ...next.outing, major: true, quiet: false } };
  return ok({ state: next, forfeit });
}

export interface Arrival {
  readonly state: GameState;
  /** What was unloaded into the refuge's stock. */
  readonly brought: Inventory;
  /** What the outing handed over or had taken on the way. */
  readonly parted: Inventory;
  readonly marks: readonly OutingMark[];
}

/** Pulls into the yard and unloads. Only now does the outing's load count as the refuge's. */
export function arriveHome(state: GameState): Result<Arrival, DayError> {
  if (state.phase !== 'day') return err({ code: 'wrong_phase' });
  if (state.where !== 'road' || !state.outing) return err({ code: 'not_on_road' });
  if (state.encounter) return err({ code: 'encounter_pending' });
  const { trunk, parted, state: unloaded } = unloadMoped(state, state.outing.trunk, state.outing.parted);
  // Keep the first evidence even if Hugo heads out again. Older trips have
  // no recorded departure, so their signs use the ordinary at-home wording.
  const { 'yard.departedMinutes': departed, ...flags } = unloaded.flags;
  const sign = signToday(state);
  const away = sign && departed !== undefined && departed < sign.hour * 60;
  return ok({
    state: {
      ...passDriveway(withShellsFound(unloaded, state.outing.shells ?? 0)),
      flags: {
        ...flags, 'yard.lastReturn': state.day, ...(away && { 'yard.signAway': state.day }),
        ...(state.day === 2 && { 'monday.returned': 1 }),
      },
      where: 'home', inventory: gain(state.inventory, trunk), outing: null,
    },
    brought: trunk,
    parted,
    marks: state.outing.marks,
  });
}

// ───────────────────────────── Phase transitions ─────────────────────────────

/** Day → night. Only possible from home: the car is in the yard before dark. */
export function startNight(state: GameState): Result<GameState, DayError> {
  if (state.phase !== 'day') return err({ code: 'wrong_phase' });
  if (state.where !== 'home') return err({ code: 'not_home' });
  if (shedInYard(state)) return err({ code: 'busy' });
  return ok({ ...recordMopedAtDoor(state), phase: 'night', hoursLeft: 0 });
}

/**
 * Night → morning, or the end: `lost` when the house fell, `held` when the last night was survived.
 * The yard handed to the next day is the simulation's own result.
 */
export function concludeNight(state: GameState, sim: NightSim): GameState {
  if (state.phase !== 'night') return state;
  const report: NightReport = sim.report();
  const kills = Object.values(report.kills).reduce((sum, n) => sum + (n ?? 0), 0);
  const yard = sim.toYard(state.yard);
  const flags = withLetterUnderDoor(withNeighborStopped(state.flags, report), report);
  // A night survived may leave something to go and see in the morning (see core/chapters.ts).
  const base: GameState = openChapters(
    {
      ...afterFiring(state, report.shellsFired ?? 0),
      yard,
      // The first night the gun fires leaves its hulls in the corridor (core/shell-trail.ts).
      // …and a night with the tins on a wire leaves what they were worth (core/rattle.ts).
      flags: markRefuge(withRattleNight(withGunFired(flags, report.night, report.shellsFired ?? 0), report), yard, report),
      lastNight: report,
      totals: { ...state.totals, kills: state.totals.kills + kills, triggers: state.totals.triggers + report.triggers },
    },
    report,
  );
  if (!report.survived) return { ...base, phase: 'lost' };
  if (state.day >= LAST_NIGHT) return owedDawn({ ...base, phase: 'held' });
  return { ...base, phase: 'morning' };
}

/** Morning → next day. Not before a chapter this morning waits for has been played (a camera is dark, someone is in the shed). */
export function startNextDay(state: GameState): GameState {
  if (state.phase !== 'morning' || chapterWaiting(state) !== null) return state;
  return beginDay(state);
}

/** At Thursday's dawn the player can walk into the yard first. The same shed
 * is still waiting, with all the morning costs and gifts already settled. */
export function yardBeforeShed(state: GameState): GameState {
  if (state.phase !== 'morning' || state.day !== SHED.night || chapterWaiting(state) !== 'shed') return state;
  return beginDay(state);
}

function beginDay(state: GameState): GameState {
  const { morningTape: _played, ...campaign } = state;
  const next: GameState = { ...campaign, phase: 'day', day: state.day + 1, where: 'home', outing: null, encounter: null };
  // What the chapters already played still do to every morning: a dressing, a man to water, a bundle at the gate.
  const dawn = dawnOf(next);
  return { ...next, hoursLeft: Math.max(0, DAY_HOURS + dawn.hours), inventory: gain(next.inventory, dawn.gift) };
}

// ───────────────────────────── The orchard ─────────────────────────────

export type OrchardError = { readonly code: 'not_awaited' } | { readonly code: 'no_fate' };

/**
 * How the morning in the orchard ended, written into the campaign: the day starts with both arms,
 * or late and with one, or the run stops there.
 */
export function settleOrchard(state: GameState, ending: Ending): Result<GameState, OrchardError> {
  if (!awaitsOrchard(state)) return err({ code: 'not_awaited' });
  if (isFate(ending)) return ok({ ...state, phase: 'lost', fate: ending });
  const settled: GameState = { ...state, orchard: ending };
  const day = startNextDay(settled);
  // The day it happens, part of the morning is spent face down in the grass.
  return ok({ ...day, hoursLeft: Math.max(0, day.hoursLeft - (ending === 'maimed' ? ORCHARD.faintHours : ORCHARD.sparedHours)) });
}

/** Restore the entry, including work done before opening the shed from the yard. */
export function retryChapter(state: GameState): Result<{ state: GameState; chapter: ChapterId }, OrchardError> {
  if (state.phase !== 'lost' || state.fate === null || state.fate === 'charred' || state.fate === 'horn' || state.fate === 'lift' || state.fate === 'outside' || state.fate === 'werewolves') return err({ code: 'no_fate' });
  const entry: GameState = { ...state, phase: state.fate === 'bitten' && state.day === SHED.night + 1 ? 'day' : 'morning', fate: null };
  const chapter = chapterWaiting(entry);
  if (chapter === null) return err({ code: 'no_fate' });
  return ok({ state: entry, chapter });
}

/** The orchard's own name for it, kept for its callers. */
export function retryOrchard(state: GameState): Result<GameState, OrchardError> {
  const again = retryChapter(state);
  return again.ok ? ok(again.value.state) : again;
}

// ───────────────────────────── The shed ─────────────────────────────

/**
 * How the morning in the shed ended, written into the campaign: the day starts with what he told (his
 * van's load in the stock, the rest on the "tonight" card) and the daylight the shed took — or the run
 * stops there.
 */
export function settleShed(state: GameState, result: ShedResult): Result<GameState, OrchardError> {
  if (!awaitsShed(state)) return err({ code: 'not_awaited' });
  if (isShedFate(result.ending)) return ok({ ...state, phase: 'lost', fate: result.ending });
  const learned = [...new Set([...state.intel, ...result.learned])];
  const stocked = learned.includes('stash') && !state.intel.includes('stash') ? gain(state.inventory, SHED.stash) : state.inventory;
  // The yard entry has already started Thursday. No second dressing or dawn.
  let witnessed = state;
  if (result.errand) witnessed = markEpic(witnessed, 'errand.' + result.errand);
  if (result.knocked) witnessed = markEpic(witnessed, 'fourthKnock');
  if (result.fragments) witnessed = markEpic(witnessed, 'firstFragments', result.fragments);
  const settled = { ...witnessed, shed: result.ending, intel: learned, inventory: stocked };
  const day = state.phase === 'morning' ? startNextDay(settled) : settled;
  return ok({ ...day, hoursLeft: Math.max(0, day.hoursLeft - result.hours) });
}

// ───────────────────────────── The radio ─────────────────────────────

/**
 * How the morning on the radio ended, written into the campaign: the last day starts with what the call
 * led to — a load in the stock or a visit taken out of it, daylight spent or given, the caller's opinion of
 * the player — and the call itself kept, for the night's door and the end. Nothing here ends a run.
 */
export function settleRadio(state: GameState, result: RadioResult): Result<GameState, OrchardError> {
  const call = state.radio.call;
  if (!awaitsRadio(state) || !call) return err({ code: 'not_awaited' });
  const after = aftermathOf(call, result.answer, state.inventory);
  const { stock, took } = stockAfter(state.inventory, after);
  const rival = rivalOf(call.caller);
  const people = rival && after.standing ? { ...state.people, [rival]: { ...acquaintance(state, rival), standing: after.standing } } : state.people;
  const radio = { stage: 'done', call, ending: result.ending, answer: result.answer, sighted: [...result.sighted], paid: after.pay, took } as const;
  const day = startNextDay({ ...state, inventory: stock, people, radio });
  return ok({ ...day, hoursLeft: Math.min(DAY_HOURS, Math.max(0, day.hoursLeft - result.hours - after.hours)) });
}

const clockMinutes = (hoursLeft: number) => Math.round((7 + (DAY_HOURS - hoursLeft)) * 60);

/** Round once on the same side of the clock. A half-minute repair must not move the target a minute earlier. */
export const daylightMinutes = (hoursLeft: number) => clockMinutes(0) - clockMinutes(hoursLeft);

/** The yard closes at 19:00. The desk runs from 21:00 through midnight to 06:00. */
export const nightClockLabel = (progress: number): string => timeLabel(Math.round((21 + progress * 9) * 60) % (24 * 60));

/** The same hour to the second, as a camera stamps it: read off one clock, it can neither part from the label nor go back. */
export function nightTimestamp(progress: number): string {
  const clock = nightClockLabel(progress);
  // The label rounds to the nearest minute, so a minute of it starts half a minute early.
  const seconds = clock === '06:00' ? 0 : Math.floor((((21 + progress * 9) * 60 + .5) % 1) * 60);
  return `${clock}:${String(seconds).padStart(2, '0')}`;
}

export const clockLabel = (hoursLeft: number): string => timeLabel(clockMinutes(hoursLeft));

function timeLabel(total: number): string {
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}
