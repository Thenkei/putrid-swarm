import { describe, expect, it } from 'vitest';
import { yardMoment } from '../src/core/day-rhythm';
import { duskChoices } from '../src/core/dusk';
import { arriveHome, newGame, travelTo } from '../src/core/game';
import { noteFailingCamera } from '../src/core/orchard';
import { pokeTins, rigRattle } from '../src/core/rattle';
import { deserialize, serialize } from '../src/core/save';
import type { GameState } from '../src/core/types';
import { answerIncident } from '../src/core/week';

function monday(hoursLeft: number, incident?: 'parcel' | 'tow'): GameState {
  return { ...newGame(11), day: 2, hoursLeft,
    flags: incident ? { 'week.version': 1, ['week.date.' + incident]: 2 } : {} };
}

describe('Monday in the yard', () => {
  it.each(['parcel', 'tow'] as const)('leaves %s playable before calling attention to it', id => {
    const dawn = monday(12, id);
    expect(yardMoment(dawn)).toBe('carrier');
    expect(yardMoment({ ...dawn, flags: { ...dawn.flags, 'monday.carrier': 1 } })).toBeNull();
    const helped = answerIncident(dawn, id, 'help')!;
    expect(helped.hoursLeft).toBe(11.5);
    expect(yardMoment({ ...helped, hoursLeft: 7 })).toBe('camera');
    expect(yardMoment(monday(7 + 1 / 60, id))).toBe('carrier');
    expect(yardMoment(monday(7, id))).toBe(id);
    expect(yardMoment(monday(7 - 1 / 60, id))).toBe(id);
    expect(yardMoment(monday(3, id))).toBe('camera');
    expect(yardMoment(monday(1 / 6, id))).toBe('camera');
    expect(yardMoment(noteFailingCamera(monday(1 / 6, id)))).toBe(id);
    expect(answerIncident(monday(1 / 6, id), id, 'help')).toBeNull();
    expect(answerIncident(monday(1 / 6, id), id, 'keep')).not.toBeNull();
  });

  it('keeps the first return before noon across a save, without interrupting an outing', () => {
    const trip = travelTo(monday(12, 'parcel'), 'hardware');
    if (!trip.ok) throw new Error(trip.error.code);
    const away = trip.value.state;
    expect(yardMoment(away)).toBeNull();
    const home = arriveHome({ ...away, where: 'road', encounter: null });
    if (!home.ok) throw new Error(home.error.code);
    const resumed = deserialize(serialize(home.value.state))!;
    expect(resumed.hoursLeft).toBeGreaterThan(7);
    expect(yardMoment(resumed)).toBe('parcel');
    expect(yardMoment({ ...resumed, day: 3 })).toBeNull();
    expect(yardMoment({ ...resumed, phase: 'night' })).toBeNull();
  });

  it('suggests a wire only while feasible and never spends anything on an inspection', () => {
    const state = monday(.25 - Number.EPSILON);
    expect(yardMoment(state)).toBe('camera');
    const seen = noteFailingCamera(state);
    expect(yardMoment(seen)).toBe('tins');
    expect(duskChoices(seen)?.tins).toBe(true);
    expect(rigRattle(seen, 'verger')).toBeNull();
    expect(duskChoices({ ...seen, hoursLeft: 14 / 60 })?.tins).toBe(false);
    expect(yardMoment({ ...seen, hoursLeft: 14 / 60 })).toBeNull();
    expect(yardMoment({ ...seen, inventory: { ...seen.inventory, wire: 0 } })).toBeNull();
    const idea = pokeTins(seen).state;
    expect(idea.inventory).toEqual(state.inventory);
    expect(idea.hoursLeft).toBe(state.hoursLeft);
    expect(idea.rng).toEqual(state.rng);
    const set = rigRattle(idea, 'verger', 'knee')!;
    expect(set.hoursLeft).toBe(0);
    expect(set.inventory.wire).toBe(state.inventory.wire - 1);
    expect(yardMoment(deserialize(serialize(set))!)).toBeNull();
    expect(rigRattle(set, 'verger')).toBeNull();
  });
});
