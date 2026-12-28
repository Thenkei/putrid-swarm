import { LOCATIONS } from './data/locations';
import { epicFlag, GARDEN_NIGHT, markEpic } from './epics';
import { loseDaylight, searchStop } from './game';
import { FAILED_ATTEMPT_NOISE, makeNoise } from './street-noise';
import type { GameState, NeighborId } from './types';

type Recording = 'message' | 'pane' | 'thanks' | 'dance' | 'convoy';
export type Memory = Recording | 'flour' | 'box' | 'date' | 'car' | 'fair' | 'bill' | 'bike' | 'poster' | 'mix' | 'lights';
export const remembers = (s: GameState, key: Memory) => epicFlag(s, 'band.' + key) > 0;
export const drummerHome = (s: GameState) => epicFlag(s, 'neighbor') > 0;

export function remember(s: GameState, key: Memory): GameState {
  // Old saves may have heard the shorter call. Only playing its new last line reveals the flour.
  if (key === 'thanks' && !remembers(s, 'flour')) s = markEpic(s, 'band.flour', s.day);
  return remembers(s, key) ? s : markEpic(s, 'band.' + key, s.day);
}

export function calls(s: GameState): Recording[] {
  const messages: Recording[] = [];
  if (s.day === 7 && drummerHome(s)) messages.push('dance');
  if (s.day >= 6) messages.push('convoy');
  if (s.day > GARDEN_NIGHT && drummerHome(s)) messages.push('thanks');
  // Left at 06:12 before the crossing. It survives even if his kitchen stays dark.
  if (s.day >= GARDEN_NIGHT) messages.push('pane');
  messages.push('message');
  return messages;
}

// The marks left by the last sound check, on the three strips in stage order.
export const MIX = [3, 2, 4] as const;
export type Levels = [number, number, number];
export function checkMix(levels: Levels) {
  if (levels.some(v => v >= 5)) return 'feedback';
  if (levels.every((v, i) => v === MIX[i])) return 'tape';
  return 'unbalanced';
}

export type HallAction = 'mix' | 'lights' | 'feedback';
export const HALL_HOURS = { mix: .25, lights: .5, feedback: .5 } as const;

export function hallOpen(s: GameState): boolean {
  return s.phase === 'day' && s.where === 'townhall' && s.outing?.to === 'townhall'
    && s.day >= LOCATIONS.townhall.unlockDay && !s.encounter
    && !searchStop(s, LOCATIONS.townhall) && epicFlag(s, 'band.feedback') !== s.day;
}

/** All work is optional. Even a failed sound check leaves the return trip paid for. */
export function hallAction(s: GameState, action: HallAction): GameState {
  if (!hallOpen(s) || s.hoursLeft + 1e-9 < LOCATIONS.townhall.travelHours + HALL_HOURS[action]) return s;
  if (action !== 'feedback' && remembers(s, action)) return s;
  const paid = loseDaylight(s, HALL_HOURS[action] * 60);
  if (action === 'feedback') {
    const loud = makeNoise(paid, FAILED_ATTEMPT_NOISE);
    return markEpic({ ...loud, outing: { ...s.outing!, quiet: false } }, 'band.feedback', s.day);
  }
  return remember(paid, action);
}

// Each number is one print on the contact sheet. No photos from another run.
export function albumPrints(s: GameState): number[] {
  const met = (who: NeighborId) => Object.keys(s.flags).some(key => key.startsWith('met:' + who + ':') && s.flags[key]);
  const photos = [0];
  if (met('mechanic') || remembers(s, 'bill')) photos.push(1);
  if (met('mail') || s.flags['road:mail'] || epicFlag(s, 'readComplaint')) photos.push(2);
  if (s.shed === 'freed' || remembers(s, 'bike') || epicFlag(s, 'fourthKnock')) photos.push(3);
  if (met('mower') || s.flags['dance:posted']) photos.push(4);
  if (met('chief')) photos.push(5);
  if (met('mayor')) photos.push(6);
  if (remembers(s, 'fair') || remembers(s, 'mix') || s.flags['dance:read']) photos.push(7);
  photos.push(8);
  return photos;
}
