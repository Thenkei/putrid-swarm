import { describe, expect, it } from 'vitest';
import { dayPeriod, pendingIncident, streetLight, yardMoment } from '../src/core/day-rhythm';
import { canLeave } from '../src/core/escape';
import { duskChoices } from '../src/core/dusk';
import { arriveHome, newGame, travelTo } from '../src/core/game';
import { noteFailingCamera } from '../src/core/orchard';
import { pokeTins, rigRattle } from '../src/core/rattle';
import { deserialize, serialize } from '../src/core/save';
import type { GameState } from '../src/core/types';
import { answerIncident, incidents } from '../src/core/week';

describe('week in the yard', () => {
  it.each([[12, 'early'], [9, 'morning'], [7, 'noon'], [5, 'afternoon'], [2, 'evening'], [0, 'night']] as const)
    ('shares the same period at %s hours remaining', (hours, period) => {
      expect(dayPeriod(hours)).toBe(period);
      expect(dayPeriod(hours + 1e-12)).toBe(period);
      if (hours < 12) expect(dayPeriod(hours + 1 / 60)).not.toBe(period);
    });

  it.each([[12, 'early'], [9 + 1 / 60, 'early'], [9, 'day'], [2 + 1 / 60, 'day'], [2, 'late'], [0, 'late']] as const)
    ('lights the street outside a search at %s hours remaining: %s', (hours, light) => {
      expect(streetLight(hours)).toBe(light);
    });

  it.each([['visitor', 3], ['tracks', 9], ['rail', 9], ['fuse', 7], ['toll', 7], ['flood', 5]] as const)
    ('announces %s in its own time and accepts an early decision', (id, hoursLeft) => {
      const day = incidents[id];
      const start = { ...newGame(11), day, flags: { 'week.version': 1, ['week.date.' + id]: day } };
      expect(pendingIncident(start)).toBe(id);
      if (hoursLeft < 12) expect(yardMoment({ ...start, hoursLeft: hoursLeft + 1 / 60 })).toBe(day === 4 ? 'wifeNote' : null);
      expect(yardMoment({ ...start, hoursLeft })).toBe(id);
      expect(yardMoment({ ...start, hoursLeft: .25 })).toBe(id);
      const after = answerIncident(start, id, 'keep')!;
      expect(pendingIncident(after)).toBeNull();
      expect(yardMoment({ ...after, hoursLeft })).toBe(day === 4 ? 'slip' : null);
      if (day === 5) expect(yardMoment({ ...after, hoursLeft: 7 })).toBe('slip');
    });

  it('leaves the convoy open at precisely ten even as the period changes', () => {
    const state = { ...newGame(11), day: 7, hoursLeft: 9 };
    expect(canLeave(state)).toBe(true);
    expect(yardMoment(state)).toBe('convoy');
    expect(canLeave({ ...state, hoursLeft: 9 - 1 / 60 })).toBe(false);
    expect(yardMoment({ ...state, hoursLeft: 9 - 1 / 60 })).not.toBe('convoy');
  });

  it('lets the window and the post take over only when the related items are present', () => {
    const yard = { ...newGame(11), day: 3, hoursLeft: 7 };
    expect(yardMoment(yard)).toBe('lamp');
    expect(yardMoment({ ...yard, flags: { 'epic.lamp': 1 } })).toBeNull();
    expect(yardMoment({ ...yard, day: 4, hoursLeft: 7.25 })).toBe('wifeNote');
    expect(yardMoment({ ...yard, day: 4 })).toBe('slip');
    expect(yardMoment({ ...yard, day: 4, flags: { 'epic.found.slipBack': 1 } })).toBeNull();
  });
});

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
