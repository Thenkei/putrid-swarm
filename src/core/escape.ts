import type { GameState } from './types';
import { DAY_HOURS } from './data/locations';
import { drummerHome, remembers } from './band';
import { epicFlag } from './epics';
import { decision } from './week';
import { hasLeftArm } from './orchard';
import { neighborsStopped } from './game';
import { danceStage } from './last-dance';

export const ESCAPE_ENDINGS = ['detour', 'cold', 'bus', 'survivors', 'sunday'] as const;
export type EscapeEnding = typeof ESCAPE_ENDINGS[number];
export const CONVOY = 11 * 60;
const ROAD_OPEN = 8 * 60 + 10;
const DAWN = 7 * 60;
export const departureMinute = (hours: number) => DAWN + Math.round((DAY_HOURS - hours) * 60);
/** How much of the day has gone by at a minute of the clock, from 0 at seven in the morning to 1 at dusk. */
export const dayProgress = (minutes: number) => (minutes - DAWN) / (DAY_HOURS * 60);
export const canLeave = (s: GameState) => s.phase === 'day' && s.day === 7 && s.where === 'home'
  && departureMinute(s.hoursLeft) <= CONVOY - 60;

export const PASS_SAVING = 8;
export const knowsPostalRoute = (s: Pick<GameState,'flags'>) =>
  Boolean(s.flags['road:mail']) || decision(s,'parcel') === 'help';

// By the time the last bus reaches the cemetery it is dark. Leave a seat
// empty for each neighbour who fell in the yard earlier in this run.
export const BUS_RIDERS = ['mail', 'mechanic', 'mayor'] as const;

// Old journeys start with "pack". Keep their clocks and decisions intact on reload and rewind.
function history(s: GameState) {
  const pact = epicFlag(s, 'moonPact');
  const stopped = neighborsStopped(s);
  return {
    drummer: drummerHome(s),
    mixed: remembers(s, 'mix'),
    heardPane: remembers(s, 'pane'),
    bus: BUS_RIDERS.filter(who => !stopped.includes(who)),
    dance: danceStage(s),
    mowerStopped: stopped.includes('mower'),
    mail: knowsPostalRoute(s),
    depotKey: decision(s,'rail') === 'help',
    permit: decision(s,'toll') === 'help',
    wolves: pact === 1 || (!pact && Boolean(epicFlag(s, 'cub'))),
    familySeen: !!epicFlag(s, 'familySeen'),
    oneArm: !hasLeftArm(s),
    grudge: s.people.dealer?.standing === 'grudge',
    clearance: 25 + ((s.seed >>> 0) % 3) * 10,
  };
}

const choices = {
  call: ['goodbye', 'pack'],
  farewell: ['load'],
  seat: ['leonie', 'marcel', 'alone'],
  boot: ['can', 'cutters'],
  fork: ['inspect', 'tracks', 'arrow', 'postal'],
  forest: ['rescue', 'leave', 'siding', 'packAid'],
  station: ['receipt', 'brace', 'fill', 'rush'],
  barrier: ['ledger', 'vouch', 'drop', 'pass'],
  bridge: ['stone', 'rail', 'wait'],
  crossing: ['cross', 'cut', 'guide', 'wait', 'return'],
  signal: ['welcome', 'silence'],
  ridge: ['turn', 'stayOut'],
} as const;
export type Stop = keyof typeof choices;
export type Move = typeof choices[Stop][number];
export interface Route {
  stop: Stop;
  minutes: number;
  passenger?: 'leonie' | 'marcel';
  can: boolean;
  cutters: boolean;
  inspected?: boolean;
  ticket?: boolean;
  braced?: boolean;
  checked?: boolean;
  week?: ReturnType<typeof history>;
  delay?: number;
  rescued?: boolean;
  jam?: boolean;
  missedTurn?: boolean;
  ending?: EscapeEnding;
}

/** Only the current convoy waits for the road to open. Old saves left at once. */
export function departureWait(r: Route): number {
  return r.week && (r.stop === 'seat' || r.stop === 'boot') ? Math.max(0, ROAD_OPEN - r.minutes) : 0;
}

/** A sign that has not been checked must not give away the detour through
 * either a travel time or an arrival time. */
export function travelEstimate(r: Route, move: Move, after: Route) {
  if (!r.inspected && (move === 'tracks' || move === 'arrow')) return null;
  const minutes = after.minutes - r.minutes;
  if (!minutes) return null;
  return { minutes, arrival: after.minutes, wait: departureWait(r) };
}

/** The roads of the last day. What each of them looks like is in render/road-country.ts. */
export type ConvoyRoad = 'valley' | 'ruts' | 'main' | 'round' | 'pines' | 'siding' | 'orchards' | 'river';

// The decisions that are followed by a drive, and the road each one takes. Whoever is left behind or taken along on the
// way out of a stop, the road from there to the next is the same.
const ROADS: Partial<Record<Move, ConvoyRoad>> = {
  alone: 'valley', can: 'valley', cutters: 'valley',
  tracks: 'ruts', arrow: 'main', postal: 'round',
  rescue: 'pines', leave: 'pines', packAid: 'pines', siding: 'siding',
  fill: 'orchards', rush: 'orchards',
  vouch: 'river', drop: 'river', pass: 'river',
};
export const isDrive = (move: Move) => ROADS[move] !== undefined;

export interface ConvoyLeg {
  readonly road: ConvoyRoad;
  /** How many stretches have been driven, this one included. Looking at things on the way does not count. */
  readonly number: number;
  /** The hour told over the road, in minutes of the day. */
  readonly minutes: number;
}

/** The stretch the last decision set out on. It is read off the log alone: a reload or another go at it finds it again. */
export function convoyLeg(s: GameState): ConvoyLeg | undefined {
  const log = s.phase === 'escape' ? s.escape : undefined;
  const last = log?.at(-1);
  const road = last && ROADS[last];
  const trip = road && route(s.hoursLeft, log!, s);
  if (!road || !trip) return;
  return { road, number: log!.filter(isDrive).length, minutes: trip.minutes };
}

// The shore is the same even if the wagon runs dry before reaching the ramp.
export function landing(r: Route) {
  return r.minutes <= CONVOY ? 'ferry' : r.rescued ? 'skiff' : 'chain';
}

export type Passage = 'cross' | 'guide' | 'cut';
function passage(r: Route): Passage | undefined {
  if (!r.can) return;
  const shore = landing(r);
  if (shore === 'ferry') return 'cross';
  if (shore === 'skiff') return 'guide';
  if (r.cutters) return 'cut';
}

// Revisit the last chance to get petrol, keeping any work at the pump.
export function beforeEmptyTank(r: Route, log: readonly Move[]) {
  if (r.ending || r.stop !== 'crossing' || r.can) return;
  const index = log.indexOf('rush');
  if (index >= 0) return log.slice(0, index);
}

export function moves(r: Route): readonly Move[] {
  if (r.ending) return [];
  if (r.stop === 'call') return r.week ? ['goodbye'] : ['pack'];
  if (r.stop === 'fork') return choices.fork.filter(m => m === 'postal' ? r.week?.mail : m !== 'inspect' || !r.inspected);
  if (r.stop === 'forest') return choices.forest.filter(m =>
    m === 'packAid' ? r.week?.wolves : m === 'siding' ? r.passenger === 'marcel' || r.week?.depotKey : true);
  if (r.stop === 'station') {
    const brace = r.week?.oneArm && !r.braced;
    return choices.station.filter(m => m === 'receipt' ? !r.ticket : m === 'brace' ? !r.can && brace
      : m === 'fill' ? !r.can && !brace : true);
  }
  if (r.stop === 'barrier') {
    if (!r.passenger) return ['pass'];
    return r.checked ? ['vouch', 'drop'] : ['ledger', 'vouch', 'drop'];
  }
  if (r.stop === 'crossing') {
    const drive = passage(r);
    return drive ? [drive, 'wait', 'return'] : ['wait', 'return'];
  }
  return choices[r.stop];
}

export const PUMP = { target: 5, max: 8 } as const;
export const CB = { first: 12, last: 24, start: 14 } as const;
export const convoyChannel = (seed: number) => 16 + (seed >>> 0) % 7;
export interface EscapeGear {
  readonly pressure?: number;
  readonly dial?: number;
}

// These settings take no time. Keep them on reload and when undoing a later
// choice, but never carry a primed hose or a tuned CB back before its stop.
export function escapeGear(r: Route, log: readonly Move[], input: unknown): EscapeGear | undefined {
  if (!input || typeof input !== 'object') return;
  const { pressure, dial } = input as Record<string, unknown>;
  const atPump = r.stop === 'station' && moves(r).includes('fill');
  const usedPump = log.includes('cutters') && (log.includes('fill') || log.includes('rush'))
    && (!r.week?.oneArm || r.braced);
  const reachedRadio = log.some(m => m === 'vouch' || m === 'drop' || m === 'pass');
  const gear: EscapeGear = {
    ...((atPump || usedPump) && typeof pressure === 'number' && Number.isInteger(pressure)
      && pressure > 0 && pressure <= PUMP.max && { pressure }),
    ...(reachedRadio && typeof dial === 'number' && Number.isInteger(dial)
      && dial >= CB.first && dial <= CB.last && dial !== CB.start && { dial }),
  };
  return gear.pressure || gear.dial ? gear : undefined;
}

// Replaying a prefix restores the exact passenger, supplies and clock.
export function route(hours: number, log: readonly unknown[], state?: GameState): Route | null {
  const r: Route = { stop: 'call', minutes: departureMinute(hours), can: false, cutters: false };
  if (state && log[0] !== 'pack') r.week = history(state);
  const week = r.week;
  for (const action of log) {
    if (!moves(r).includes(action as Move)) return null;
    switch (action) {
      case 'goodbye': r.stop = 'farewell'; break;
      case 'load': case 'pack': r.stop = 'seat'; break;
      case 'leonie': case 'marcel':
        r.passenger = action;
        r.stop = 'boot';
        break;
      case 'alone': case 'can': case 'cutters':
        r.can = action !== 'cutters';
        r.cutters = action !== 'can';
        // The first outbound convoy is held until the road opens at 08:10.
        r.minutes += departureWait(r) + 12;
        r.stop = 'fork';
        break;
      case 'inspect': r.inspected = true; r.minutes += 3; break;
      case 'postal': case 'tracks': case 'arrow':
        if (!week) {
          r.minutes += action === 'tracks' ? 12 : 40;
          r.stop = 'station';
          break;
        }
        r.missedTurn = !r.passenger && !r.inspected && action !== 'postal';
        r.minutes += (action === 'postal' ? 8 : action === 'tracks' ? 22 : 50) + (r.missedTurn ? 15 : 0);
        r.delay = week.clearance + (r.minutes >= 555 ? 20 : 0);
        r.stop = 'forest';
        break;
      case 'rescue': case 'leave': case 'packAid': case 'siding':
        r.rescued = action === 'rescue' || action === 'packAid';
        if ((action === 'leave' || action === 'siding') && r.passenger === 'leonie') delete r.passenger;
        r.minutes += action === 'siding' ? 6 : action === 'packAid' ? 8
          : r.delay! + (action !== 'rescue' ? 0 : r.passenger === 'leonie' ? 5 : 18);
        r.stop = 'station';
        break;
      case 'receipt': r.ticket = true; r.minutes += 2; break;
      case 'brace': r.braced = true; r.minutes += r.passenger ? 1 : 7; break;
      case 'fill': case 'rush':
        if (action === 'fill') r.can = true;
        r.minutes += action === 'fill' ? 26 : 14;
        if (week) {
          r.jam = r.minutes >= CONVOY - 15;
          r.minutes += (week.grudge ? 20 : 0) + (r.jam ? 15 : 0);
        }
        r.stop = 'barrier';
        break;
      case 'ledger': r.checked = true; r.minutes += 3; break;
      case 'drop': case 'vouch': case 'pass':
        if (action === 'drop') delete r.passenger;
        r.minutes += (action === 'vouch' ? 20 : 12) - (week?.permit ? PASS_SAVING : 0);
        r.stop = 'bridge';
        break;
      case 'rail': r.stop = 'crossing'; break;
      case 'cross': case 'cut': case 'guide':
        if (action === 'cut') r.minutes += 5;
        if (action === 'guide') r.minutes += 10;
        r.stop = 'signal';
        break;
      case 'stone': case 'return': case 'welcome': r.ending = 'detour'; break;
      case 'wait': r.ending = 'bus'; break;
      case 'silence':
        if (r.passenger === 'marcel') r.ending = 'cold';
        else if (week?.drummer) r.stop = 'ridge';
        else r.ending = 'survivors';
        break;
      case 'turn': r.ending = 'sunday'; break;
      case 'stayOut': r.ending = 'survivors'; break;
    }
  }
  return r;
}
