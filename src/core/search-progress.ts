import { Catch, CATCHES, CATCH_FUMBLE } from './catch';
import { instrumentFor, refit, validContacts } from './circuit-plan';
import { DAY_HOURS, LOCATIONS, SEARCH_HOURS } from './data/locations';
import { isDetectorSpot } from './dead-channel';
import { puzzleLevel, PUZZLE_CURVE } from './difficulty';
import { COURSE } from './fairground';
import { searchAttemptKey, searchTerms, visitKeyFor } from './game';
import { Haul } from './haul';
import { Howl } from './howl';
import { PinLock } from './pin-lock';
import { postRoute, validPath } from './post-route';
import type { Aim } from './record-throw';
import { REACH_THINGS } from './reach';
import { RING_CODES, RING_DIGITS, RINGS, RingLock } from './ring-lock';
import { atShutter } from './roadside';
import { RUMMAGE, Rummage, rummageLimit, rummageSpent } from './rummage';
import { circuitTiles, spotRng } from './scavenge';
import { Stack, stackCut } from './stack';
import { noiseKey, RECORD_RIM_NOISE, rummageNoise, streetNoise } from './street-noise';
import type { GameState } from './types';
import { PAN_ROOM, Weighing } from './weighing';

/** Only committed gestures. Animations, translated labels and loot are never saved here. */
export type SearchMove =
  | { kind: 'start' } // A paid attempt before its first committed move.
  | { kind: 'scale'; pan: readonly number[]; known: readonly number[]; weighings: number }
  | { kind: 'circuit'; turns: number; rotations: readonly number[]; contacts?: readonly number[] }
  | { kind: 'timing'; caught: number; empty: number }
  | { kind: 'rings'; digits: readonly number[]; clicks: number }
  | { kind: 'pins'; held: number; height: number; pushes: number }
  | { kind: 'rummage'; probed: readonly number[]; taken: readonly number[]; muffled?: number; limit?: 4 }
  | { kind: 'stack'; lifted: readonly number[] }
  | { kind: 'haul'; position: number; pulls: number }
  | { kind: 'reach'; brought: number; trips: number }
  | { kind: 'howl'; dead: number; heads: number }
  | { kind: 'records'; album: number; landed: boolean; aim?: Aim; rim?: true }
  | { kind: 'directory'; page: 'index' | 'address'; path?: readonly number[]; roadworks?: true }
  | { kind: 'vachette'; gates: number; untimed: boolean; steady?: true }
  | { kind: 'reveal'; found: boolean };

export interface PaidSearch {
  readonly spot: number;
  readonly attempt: string;
  readonly hoursBefore: number;
  readonly move: SearchMove;
}

const count = (n: unknown, max: number): n is number =>
  typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 && n <= max;
const items = (xs: unknown, max: number, last: number = RUMMAGE.items - 1): xs is number[] => Array.isArray(xs) &&
  xs.length <= max && xs.every(i => count(i, last)) && new Set(xs).size === xs.length;

function parseMove(state: GameState, raw: unknown, key: string, deal: string): SearchMove | undefined {
  if (!raw || typeof raw !== 'object' || state.where === 'home' || state.where === 'road') return;
  const { kind, weight, turns, rotations, rings, probed, taken, album, landed, page, gates, untimed, found, lifted, position, pulls, pan, known, weighings, brought, trips, dead, heads, digits, clicks, held, height, pushes, caught, empty } = raw as Record<string, unknown>;
  const tuning = PUZZLE_CURVE[puzzleLevel(state)];
  const rng = spotRng(state.seed, state.where, key, deal);
  switch (kind) {
    case 'start': return { kind };
    case 'timing':
      // Saved when one hand closed on nothing ended the search: all there was to save was the first catch.
      if (caught === undefined && empty === undefined) return { kind, caught: 1, empty: 0 };
      // What moves decides nothing here: either motion stands for both.
      if (count(caught, CATCHES) && count(empty, CATCH_FUMBLE.last) && new Catch(rng, tuning.catchWidth, 'swing').resume(caught, empty)) return { kind, caught, empty };
      break;
    case 'scale':
      // Saved when the goods still had their weight printed on them: the half hour stands, the scales start over.
      if (pan === undefined && count(weight, tuning.scale.heaviest)) return { kind: 'start' };
      if (items(pan, PAN_ROOM, tuning.scale.tags - 1) && items(known, tuning.scale.tags, tuning.scale.tags - 1) && count(weighings, Number.MAX_SAFE_INTEGER) &&
          new Weighing(rng, tuning.scale).resume(pan, known, weighings)) return { kind, pan, known, weighings };
      break;
    case 'circuit': {
      if (!count(turns, Number.MAX_SAFE_INTEGER) || !turns || !Array.isArray(rotations) ||
          rotations.length !== tuning.circuit.side ** 2 || !rotations.every(n => count(n, 3))) return;
      const extra = turns - rotations.reduce((a, b) => a + b, 0);
      if (extra < 0 || extra % 4 !== 0) return;
      // Older paid boards only needed the lamp, even if four tiles wide.
      if (!('contacts' in raw)) return { kind, turns, rotations };
      const instrument = instrumentFor(key, tuning.circuit.side);
      if (!instrument || !items(raw.contacts, 2, rotations.length - 1)) return;
      const board = circuitTiles(rng, tuning.circuit);
      refit(board, rotations);
      if (validContacts(board, instrument, raw.contacts)) return { kind, turns, rotations, contacts: raw.contacts };
      return;
    }
    case 'padlock':
      // Saved when the rings turned by themselves: the half hour stands, the lock starts over.
      if (count(rings, 3) && rings) return { kind: 'start' };
      break;
    case 'rings':
      if (Array.isArray(digits) && digits.length === RINGS && digits.every(digit => count(digit, RING_DIGITS - 1)) && count(clicks, Number.MAX_SAFE_INTEGER) &&
          new RingLock(rng, tuning.rings, RING_CODES[key]).resume(digits, clicks)) return { kind, digits, clicks };
      break;
    case 'pins':
      if (count(held, tuning.pins.pins - 1) && typeof height === 'number' && count(pushes, Number.MAX_SAFE_INTEGER) &&
          new PinLock(rng, tuning.pins).resume(held, height, pushes)) return { kind, held, height, pushes };
      break;
    case 'rummage': {
      if (!items(probed, RUMMAGE.items) || !items(taken, RUMMAGE.wanted - 1)) return;
      const { muffled, limit: savedLimit } = raw as Record<string, unknown>;
      if (muffled !== undefined && (state.where !== 'shed' || key !== 'bench' ||
          !count(muffled, tuning.rummage.loud - 1) || muffled !== probed[0])) return;
      const limit = savedLimit === undefined ? undefined : rummageLimit(key, puzzleLevel(state));
      if (savedLimit !== limit || (limit && state.where !== 'police' && state.where !== 'post')) return;
      const pile = new Rummage(rng, tuning.rummage, limit);
      if (probed.every(i => pile.probe(i, i === muffled)) && taken.every(i => pile.reveal(i).good)) {
        return { kind, probed, taken, ...(muffled !== undefined && { muffled }), ...(limit && { limit }) };
      }
      break;
    }
    case 'stack': {
      // Every lift must have been free to make, and none of them the one that ended the search.
      if (!Array.isArray(lifted) || !lifted.length || lifted.length >= tuning.stack.pieces) return;
      const pile = new Stack(rng, tuning.stack, stackCut(key));
      if (lifted.every(i => count(i, tuning.stack.pieces - 1) && !pile.isLifted(i) && pile.lift(i) === 'lifted')) return { kind, lifted };
      break;
    }
    case 'haul':
      if (count(pulls, Number.MAX_SAFE_INTEGER) && pulls && typeof position === 'number' &&
          new Haul(rng, tuning.haul).canRest(position)) return { kind, position, pulls };
      break;
    case 'reach':
      // Nothing comes out without a trip under, and the last thing out ends the search.
      if (count(brought, REACH_THINGS - 1) && count(trips, Number.MAX_SAFE_INTEGER) && trips >= brought) return { kind, brought, trips };
      break;
    case 'howl':
      if (count(dead, tuning.howl.notes) && count(heads, Number.MAX_SAFE_INTEGER) && new Howl(rng, tuning.howl).resume(dead, heads)) return { kind, dead, heads };
      break;
    case 'records': {
      if (!count(album, 2) || typeof landed !== 'boolean') return;
      const { aim, rim } = raw as { aim?: Partial<Aim>; rim?: unknown };
      if (rim !== undefined) return rim === true && landed && aim === undefined ? { kind, album, landed, rim } : undefined;
      if (aim === undefined) return { kind, album, landed };
      if (!landed && aim && count(aim.power, 100) && count(aim.loft, 100)) return { kind, album, landed, aim: { power: aim.power, loft: aim.loft } };
      break;
    }
    case 'directory': {
      const { path, roadworks } = raw as Record<string, unknown>;
      if (roadworks !== undefined) {
        if (roadworks !== true || page !== 'index' || key !== 'minitel' || state.where !== 'post' || tuning.routeLength <= 5) return;
        const { closed } = postRoute(rng, tuning.routeLength, true);
        if (path === undefined) return { kind, page, roadworks };
        if (validPath(path, tuning.routeLength, closed)) return { kind, page, path, roadworks };
        return;
      }
      if (path === undefined && (page === 'index' || page === 'address')) return { kind, page };
      if (page === 'index' && validPath(path, tuning.routeLength)) return { kind, page, path };
      break;
    }
    case 'vachette': {
      if (!count(gates, COURSE.length) || typeof untimed !== 'boolean') break;
      const { steady } = raw as Record<string, unknown>;
      if (steady === undefined) return { kind, gates, untimed };
      if (steady === true && !untimed && gates > 0 && gates < COURSE.length) return { kind, gates, untimed, steady };
      break;
    }
    case 'reveal':
      if (typeof found === 'boolean' && ((state.where === 'hardware' && key === 'counter') ||
          (!found && isDetectorSpot(state.where, key)))) return { kind, found };
  }
}

/** Recreate the deal and its original budget for prepareSearch and the results.
 * Never install this snapshot as live state. Even the last search of a visit can be resumed. */
export function searchOrigin(state: GameState, saved: PaidSearch) {
  const { where, paidSearch: _, ...rest } = state;
  if (state.phase !== 'day' || where === 'home' || where === 'road' || state.outing?.to !== where || atShutter(state)) return;
  const visit = visitKeyFor(state, where);
  const used = state.flags[visit];
  if (!used || used < 1 || !Number.isSafeInteger(used)) return;
  const flags = { ...state.flags, [visit]: used - 1 };
  let heard = 0;
  if (saved.move.kind === 'rummage') {
    const shape = PUZZLE_CURVE[puzzleLevel(state)].rummage;
    const noise = rummageSpent(saved.move.probed, shape, saved.move.muffled);
    heard = rummageNoise(noise, shape.noise);
  } else if (saved.move.kind === 'records' && saved.move.rim) heard = RECORD_RIM_NOISE;
  if (heard > streetNoise(state)) return;
  if (heard) flags[noiseKey(state, where)] = streetNoise(state) - heard;
  const before: GameState = { ...rest, where, flags, hoursLeft: saved.hoursBefore };
  if (saved.attempt === searchAttemptKey(before)) return { before, heard };
}

export function restoreSearch(state: GameState, raw: unknown): PaidSearch | undefined {
  if (!raw || typeof raw !== 'object' || state.where === 'home' || state.where === 'road') return;
  const { spot, attempt, hoursBefore, move } = raw as Record<string, unknown>;
  const location = LOCATIONS[state.where];
  if (!count(spot, location.spots.length - 1) || typeof attempt !== 'string' || attempt.length > 128 ||
      typeof hoursBefore !== 'number' || !Number.isFinite(hoursBefore) || hoursBefore > DAY_HOURS ||
      state.hoursLeft + 1e-9 < location.travelHours || hoursBefore < state.hoursLeft + SEARCH_HOURS - 1e-9) return;
  const entry = { spot, attempt, hoursBefore };
  const parsed = parseMove(state, move, location.spots[spot]!.key, attempt);
  if (!parsed) return;
  const saved = { ...entry, move: parsed };
  const start = searchOrigin(state, saved);
  if (!start) return;
  const terms = searchTerms(start.before, spot);
  if (terms.ok && !terms.value.opened) return saved;
}
