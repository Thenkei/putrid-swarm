// The shotgun shells' trail. One box of 12-gauge, three places: Gérard took his on credit at the hardware shop, the
// Chief seized half of it off the seat of the open tow truck, the other half is in Gérard's locker, and what is left
// of the shopkeeper's stock lies under his jammed till. Each paper leads to the next: the hulls in Hugo's corridor to
// the hardware shop, its sales book to Gérard's locker, the Chief's register to the station's. Nothing says to go.
// The one thing to work out is at the till: two boxes in the drawer, and the number is what counts, not the colour.
//
// The counts themselves do not move: twenty-eight at the start (a box of twenty-five and three bought singly, as the
// sales book has it), and as many found in the three places as before (core/shells.ts, core/data/locations.ts).

import { LOCATIONS } from './data/locations';
import { registerReadable } from './crossbow-search';
import { daylightMinutes, loseDaylight } from './game';
import { pinnedInvoice } from './mechanic-invoice';
import { boxTakenVisit, gunFirstFired, lockerShellsTaken } from './shells';
import type { GameState, LocationId } from './types';

/** The three places that hold shells, in the order the trail reaches them. */
export const SHELL_PLACES = ['hardware', 'garage', 'police'] as const;
export type ShellPlace = (typeof SHELL_PLACES)[number];

/** The lot that holds them in each: the till's drawer, Gérard's locker, the locker of seized goods. */
const BOX: Readonly<Record<ShellPlace, string>> = { hardware: 'counter', garage: 'locker', police: 'locker' };

export const isShellPlace = (id: LocationId): id is ShellPlace => (SHELL_PLACES as readonly LocationId[]).includes(id);

/** The lot of `place` that holds its shells, among that place's lots. */
export const shellBoxIndex = (place: ShellPlace): number => LOCATIONS[place].spots.findIndex(spot => spot.key === BOX[place]);

/** Emptied, by Hugo or by whoever came through before him. */
export const shellBoxSearched = (state: Pick<GameState, 'locations'>, place: ShellPlace): boolean =>
  state.locations[place].searched.includes(shellBoxIndex(place));

const HULL = 'shells:hull';
const BOOK = 'shells:bookRead';
const SEIZURE = 'shells:seizureRead';
const STRAYED = 'shells:strayed';

// ───────────── The hulls in the corridor ─────────────

/** The day that is starting: the one a morning opens onto, or the one being played. */
const comingDay = (state: Pick<GameState, 'day' | 'phase'>): number => state.day + Number(state.phase === 'morning');

export const hullPocketed = (state: Pick<GameState, 'flags'>): boolean => (state.flags[HULL] ?? 0) > 0;

/**
 * Red hulls on the corridor floor, from the first morning after a night the gun fired, and every morning after it
 * until one is pocketed. The dawn of day 2 already carries its two new sheets (the bread bag, the hoof tracks): hulls
 * left by night 1 wait for the morning of day 3.
 */
export function hullsWaiting(state: Pick<GameState, 'flags' | 'lastNight' | 'day' | 'phase'>): boolean {
  return gunFirstFired(state) > 0 && !hullPocketed(state) && comingDay(state) >= 3;
}

/** How many lie there this morning: what last night fired. None on a later morning, when they are only « some ». */
export const hullCount = (state: Pick<GameState, 'lastNight'>): number => state.lastNight?.shellsFired ?? 0;

/** One goes into his pocket: the calibre struck on its brass is what the till will ask for. */
export function pocketHull(state: GameState): GameState {
  return hullsWaiting(state) ? { ...state, flags: { ...state.flags, [HULL]: comingDay(state) } } : state;
}

// ───────────── The sales book on the hardware shop's counter ─────────────

/** The till is jammed on « Aucune vente »: he wrote his sales down by hand. Nobody is left to mind it being read. */
export const bookReadable = (state: Pick<GameState, 'phase' | 'where'>): boolean => state.phase === 'day' && state.where === 'hardware';

export const bookRead = (state: Pick<GameState, 'flags'>): boolean => (state.flags[BOOK] ?? 0) > 0;

/** Reading it spends no daylight. The first reading is kept, for Hugo's one remark and the lead it gives. */
export function readBook(state: GameState): GameState {
  return bookReadable(state) && !bookRead(state) ? { ...state, flags: { ...state.flags, [BOOK]: state.day } } : state;
}

/** Hugo entered the box he took under Gérard's line: the notebook says so from that moment. */
export const boxNoted = (state: Pick<GameState, 'flags'>): boolean => boxTakenVisit(state) !== undefined;

/** On a later visit than the one he took it on, the book shows his fourth line, in pencil and another hand. */
export function bookShowsHugoLine(state: Pick<GameState, 'flags' | 'locations'>): boolean {
  const taken = boxTakenVisit(state);
  return taken !== undefined && state.locations.hardware.visits > taken;
}

// ───────────── The Chief's register ─────────────

export const seizureRead = (state: Pick<GameState, 'flags'>): boolean => (state.flags[SEIZURE] ?? 0) > 0;

/** The register's page now carries the half box seized off the tow truck's seat: reading the page reads that line. */
export function readSeizure(state: GameState): GameState {
  return registerReadable(state) && !seizureRead(state) ? { ...state, flags: { ...state.flags, [SEIZURE]: state.day } } : state;
}

/**
 * On a later day than the locker was emptied under his eye, the register has a last line for what is missing from it.
 * He notes it; he does not come for it. Nothing is written for a locker emptied once he is gone.
 */
export function registerNotesMissingShells(state: Pick<GameState, 'flags' | 'day'>): number {
  const taken = lockerShellsTaken(state);
  return taken && state.day > taken.day ? taken.shells : 0;
}

/** What his report of the dawn of day 7 counts, when he writes one: the shells that left his locker while he kept it. */
export const shellsOnChiefReport = (state: Pick<GameState, 'flags'>): number => lockerShellsTaken(state)?.shells ?? 0;

// ───────────── The leads ─────────────

/**
 * Whether Hugo has read what points at `place`: a hull in his pocket or the sales book for the hardware shop, the
 * sales book for Gérard's locker, the register for the station's. From afar he knows only what he has read.
 */
export function trailRead(state: Pick<GameState, 'flags'>, place: ShellPlace): boolean {
  if (place === 'hardware') return hullPocketed(state) || bookRead(state);
  return place === 'garage' ? bookRead(state) : seizureRead(state);
}

/** The lead the map remembers under a place's name: held, and its box still there. */
export const shellLead = (state: Pick<GameState, 'flags' | 'locations'>, place: ShellPlace): boolean =>
  trailRead(state, place) && !shellBoxSearched(state, place);

/**
 * The cartridge on a place's card on the map: only once its trail has been read. On the lot itself, once Hugo is
 * standing in the place, it shows as before: there he sees.
 */
export const showsShellsOnMap = (state: Pick<GameState, 'flags' | 'locations'>, id: LocationId): boolean =>
  isShellPlace(id) && shellLead(state, id);

// ───────────── The two boxes in the till's drawer ─────────────

/** What taking the red ones costs: a quarter of an hour knocking on the counter to get the drawer back. */
export const GAUGE_STRAY_HOURS = 0.25;

export const gaugeStrayed = (state: Pick<GameState, 'flags'>): boolean => (state.flags[STRAYED] ?? 0) > 0;

/** The red box is offered once: after it, only the green ones are left to take. */
export const canStrayGauge = (state: Pick<GameState, 'flags'>): boolean => !gaugeStrayed(state);

/**
 * Red like his own, and 16-gauge: the colour is the maker, the number is the gun. It costs its quarter of an hour,
 * or whatever the day has left beyond the drive home, none if need be: it never bars the way back. The green box
 * comes afterwards all the same, with as many shells in it.
 */
export function strayGauge(state: GameState): GameState {
  return canStrayGauge(state) ? markGaugeStrayed(loseDaylight(state, GAUGE_STRAY_HOURS * 60)) : state;
}

/** The wrong box can cost only the minutes still available beyond the drive back.
 * Use the same minute rounding as the journey planner, even at the edge of dusk. */
export function gaugeMinutes(state: GameState): number {
  return daylightMinutes(state.hoursLeft) - daylightMinutes(strayGauge(state).hoursLeft);
}

/** The mark alone, for a state whose clock already carries the quarter of an hour. */
export const markGaugeStrayed = (state: GameState): GameState =>
  gaugeStrayed(state) ? state : { ...state, flags: { ...state.flags, [STRAYED]: 1 } };

// ───────────── What is left when the gun is empty ─────────────

/**
 * The house fell with the gun empty while Hugo held the lead to a box he never went for: the end screen says which,
 * the first that applies in the trail's order. For the hardware shop it takes the hull in his pocket.
 */
export function shellLeadLeftBehind(state: Pick<GameState, 'flags' | 'locations' | 'lastNight'>): ShellPlace | null {
  if (state.lastNight?.dry !== true) return null;
  const held: Readonly<Record<ShellPlace, boolean>> = { hardware: hullPocketed(state), garage: bookRead(state), police: seizureRead(state) };
  return SHELL_PLACES.find(place => held[place] && !shellBoxSearched(state, place)) ?? null;
}

/**
 * The dawn of day 5 and the day after: Gérard's nailed slip bills the shells of his locker, and the sales book said he
 * never paid for them. The notebook sets the two papers side by side and concludes nothing.
 */
export const ledgerSetBeside = (state: GameState): boolean => bookRead(state) && (pinnedInvoice(state)?.shells ?? 0) > 0;
