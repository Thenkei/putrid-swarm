import type { GameState } from './types';
import { DAY_HOURS } from './data/locations';

export const ESCAPE_ENDINGS = ['detour', 'cold', 'bus', 'survivors'] as const;
export type EscapeEnding = typeof ESCAPE_ENDINGS[number];
export const CONVOY = 11 * 60;
export const departureMinute = (hours: number) => 420 + Math.round((DAY_HOURS - hours) * 60);
export const canLeave = (s: GameState) => s.phase === 'day' && s.day === 7 && s.where === 'home'
  && departureMinute(s.hoursLeft) <= CONVOY - 60;

const choices = {
  call: ['pack'],
  seat: ['leonie', 'marcel', 'alone'],
  boot: ['can', 'cutters'],
  fork: ['inspect', 'tracks', 'arrow'],
  station: ['receipt', 'fill', 'rush'],
  barrier: ['ledger', 'vouch', 'drop', 'pass'],
  bridge: ['stone', 'rail', 'wait'],
  crossing: ['cross', 'cut', 'wait', 'return'],
  signal: ['welcome', 'silence'],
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
  checked?: boolean;
  ending?: EscapeEnding;
}

export function moves(r: Route): readonly Move[] {
  if (r.ending) return [];
  if (r.stop === 'fork' && r.inspected) return ['tracks', 'arrow'];
  if (r.stop === 'station') return choices.station.filter(m => !(m === 'receipt' && r.ticket) && !(m === 'fill' && r.can));
  if (r.stop === 'barrier') {
    if (!r.passenger) return ['pass'];
    return r.checked ? ['vouch', 'drop'] : ['ledger', 'vouch', 'drop'];
  }
  if (r.stop === 'crossing') {
    if (!r.can) return ['wait', 'return'];
    if (r.minutes <= CONVOY) return ['cross', 'wait', 'return'];
    return r.cutters ? ['cut', 'wait', 'return'] : ['wait', 'return'];
  }
  return choices[r.stop];
}

// Store only the decisions. Replaying a prefix restores the exact passenger, supplies and clock.
export function route(hours: number, log: readonly unknown[]): Route | null {
  const r: Route = { stop: 'call', minutes: departureMinute(hours), can: false, cutters: false };
  for (const action of log) {
    if (!moves(r).includes(action as Move)) return null;
    switch (action) {
      case 'pack': r.stop = 'seat'; break;
      case 'leonie': case 'marcel':
        r.passenger = action;
        r.stop = 'boot';
        break;
      case 'alone': case 'can': case 'cutters':
        r.can = action !== 'cutters';
        r.cutters = action !== 'can';
        r.minutes += 12;
        r.stop = 'fork';
        break;
      case 'inspect': r.inspected = true; r.minutes += 3; break;
      case 'tracks': case 'arrow':
        r.minutes += action === 'tracks' ? 12 : 40;
        r.stop = 'station';
        break;
      case 'receipt': r.ticket = true; r.minutes += 2; break;
      case 'fill': case 'rush':
        if (action === 'fill') r.can = true;
        r.minutes += action === 'fill' ? 26 : 14;
        r.stop = 'barrier';
        break;
      case 'ledger': r.checked = true; r.minutes += 3; break;
      case 'drop': case 'vouch': case 'pass':
        if (action === 'drop') delete r.passenger;
        r.minutes += action === 'vouch' ? 20 : 12;
        r.stop = 'bridge';
        break;
      case 'rail': r.stop = 'crossing'; break;
      case 'cross': case 'cut':
        if (action === 'cut') r.minutes += 5;
        r.stop = 'signal';
        break;
      case 'stone': case 'return': case 'welcome': r.ending = 'detour'; break;
      case 'wait': r.ending = 'bus'; break;
      case 'silence': r.ending = r.passenger === 'marcel' ? 'cold' : 'survivors'; break;
    }
  }
  return r;
}
