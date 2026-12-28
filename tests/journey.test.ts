import { describe, expect, it } from 'vitest';
import { markEpic } from '../src/core/epics';
import { newGame, travelTo } from '../src/core/game';
import { journey, roadMotion, STATIONS, tuned } from '../src/core/journey';
import { rollCall } from '../src/core/radio';
import { createRng } from '../src/core/rng';
import { passBy, roadStop, honkTwice } from '../src/core/roadside';
import { deserialize, serialize } from '../src/core/save';
import type { GameState } from '../src/core/types';
import { missingRound, relay } from '../src/scenes/road-lines';

const start = (day: number, flags: Record<string, number> = {}): GameState => ({ ...newGame(33), day, flags });
function visit(state: GameState, target: 'garage' | 'grocery' = 'garage') {
  const trip = travelTo(state, target);
  if (!trip.ok) throw Error(trip.error.code);
  return trip.value.state;
}

describe('on the road', () => {
  it('leaves the baker’s slot silent before Thursday and after any outcome except release', () => {
    for (const day of [1, 2, 3, 4]) expect(relay('town', start(day))).toBeUndefined();
    for (const shed of ['waiting', 'chained', 'finished', 'emptied'] as const) {
      for (const day of [5, 6, 7]) expect(relay('town', { ...start(day), shed })).toBeUndefined();
    }
    expect(missingRound('quiet')).not.toMatch(/chaîne|remise/);
    expect(missingRound('chained')).toContain('chaîne');
    expect(missingRound('finished')).toBe(missingRound('emptied'));
  });

  it('returns the baker to the air after release, and keeps the morning delivery in the morning', () => {
    const freed = deserialize(serialize({ ...start(6), shed: 'freed' }))!;
    expect(relay('town', { ...freed, hoursLeft: 8 })).toBe('vo_cb_baker_1');
    expect(relay('town', { ...freed, hoursLeft: 7 })).toBe('vo_cb_baker_2');
    expect(relay('town', { ...freed, hoursLeft: 5 })).toBe('vo_cb_baker_3');
  });

  it('does not make the ham dismiss a real answer as the wind', () => {
    const s = start(7);
    const call = rollCall(s, createRng(s.seed));
    expect(call.caller).toBe('ham');
    const radio = { ...s.radio, stage: 'done' as const, call };
    expect(relay('pirate', { ...s, radio })).toBe('vo_cb_ham_gone');
    for (const answer of ['stay', 'many', 'info'] as const) {
      expect(relay('pirate', { ...s, radio: { ...radio, answer } })).toBeUndefined();
    }
    expect(relay('news', s)).toBe('vo_cb_news_3');
  });

  it('airs at most one chapter per day, independently of the number of stops', () => {
    const sequence = ['discover', 'beat', 'fading', 'alert', 'dead', 'hum', 'quiet'];
    for (const [index, chapter] of sequence.entries()) {
      const day = index + 1;
      const first = journey(start(day), true);
      expect(first.chapter).toBe(chapter);
      if (day >= 6) expect(first.station).toBe('off');
      const repeat = journey(start(day, { 'fm:day': day }), true);
      expect(repeat.chapter).toBeUndefined();
      expect(repeat.station).toBe('off');
      expect(repeat.seconds + 1.25).toBeLessThan(5);
    }
  });

  it('keeps the dial off across saves, even on the day of the emergency bulletin', () => {
    const s = start(4, { 'fm:preset': STATIONS.indexOf('off') });
    const saved = deserialize(serialize(s))!;
    expect(journey(saved, true, 'camper')).toMatchObject({ station: 'off', approach: 'camper' });
    expect(tuned(start(4, { 'fm:preset': 999 }))).toBe('rock');
    expect(saved.rng).toBe(s.rng);
    expect(saved.hoursLeft).toBe(s.hoursLeft);
  });

  it('saves the thought for the way home, after an ambush, and never repeats it', () => {
    const trip = visit(start(4), 'grocery');
    const spare = markEpic(trip, 'spare', 4);
    expect(journey(spare, false, 'ambush').thought).toBeUndefined();
    expect(journey(spare, false).thought).toBe('bottle');
    const after = deserialize(serialize({ ...spare, flags: { ...spare.flags, 'fm:thought:bottle': 1 } }))!;
    expect(journey(after, false).thought).not.toBe('bottle');
    expect(journey({ ...after, orchard: 'maimed' }, false).thought).toBe('arm');
  });

  it('the accordion takes more than one tuning and a night to stick', () => {
    const flags = { 'fm:dance': 2, 'fm:firstDance': 1 };
    expect(journey(visit(start(1, flags)), false).thought).not.toBe('dance');
    expect(journey(visit(start(2, flags)), false).thought).toBe('dance');
  });

  it('passing the camper gives neither a second stop nor his introduction at the garage', () => {
    const s = start(4);
    const passed = passBy(s, 'camper');
    expect(roadStop(passed, 'garage')).toBeNull();
    expect(passed.people).toEqual(s.people);
    const arrived = visit(passed);
    expect(honkTwice(arrived)).toBe(arrived);
    expect(journey(arrived, false).thought).toBe('camper');
    expect(arrived.hoursLeft).toBe(visit(s).hoursLeft);
  });

  it('the vehicle slows to a stop without moving the person it approaches', () => {
    expect(roadMotion(0, true)).toEqual({ remaining: 0, speed: 0 });
    for (const hz of [24, 60, 120]) {
      let distance = 0;
      for (let i = 0; i < 5 * hz; i++) distance += roadMotion(5 - (i + 0.5) / hz, true).speed / hz;
      expect(distance).toBeCloseTo(roadMotion(5, true).remaining, 4);
    }
  });
});
