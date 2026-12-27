import { describe, expect, it } from 'vitest';
import { DAY_HOURS, DAY_START_HOUR } from '../src/core/data/locations';
import { markEpic } from '../src/core/epics';
import { arriveHome, leaveLocation, newGame, prepareSearch, searchSpot, startNextDay, travelTo } from '../src/core/game';
import { mechanicAtBench, mechanicOnRoad, mechanicWhereabouts, TOW_TRUCK_HOUR } from '../src/core/mechanic-hours';
import { mechanicInvoice, mechanicShellsBilled, MOPED_ANSWER_COUNT, mopedAnswersLeft, recordMopedAnswer } from '../src/core/mechanic-invoice';
import { deserialize, serialize } from '../src/core/save';
import type { GameState, Result } from '../src/core/types';
import { en } from '../src/i18n/en';
import { fr } from '../src/i18n/fr';

function unwrap<T>(result: Result<T, unknown>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  return result.value;
}

/** Daylight left when the clock reads `hour`. */
const at = (hour: number) => DAY_HOURS + DAY_START_HOUR - hour;
/** Leaves home so as to pull up at the garage at `hour`. */
const arrive = (state: GameState, hour: number) => unwrap(travelTo({ ...state, hoursLeft: at(hour) + 0.5 }, 'garage'));
/** Back home from the garage. */
const goHome = (state: GameState) => unwrap(arriveHome(unwrap(leaveLocation(state)).state)).state;
/** Home, through the night, to the next morning, by way of a save. */
const nextMorning = (state: GameState) => deserialize(serialize(startNextDay({ ...goHome(state), phase: 'morning' })))!;
/** The moped left the garage on the afternoon of `takenOn`; it is now the morning of `day`. */
const mopedTaken = (takenOn: number, day: number): GameState => markEpic(markEpic({ ...newGame(7), day }, 'moped'), 'mopedDay', takenOn);

describe('Gérard’s afternoon round', () => {
  it('keeps him at his bench until 14 h and on the road from 14 h until dark, every day he is alive', () => {
    expect(TOW_TRUCK_HOUR).toBe(14);
    for (const day of [1, 2, 3, 4]) {
      expect(mechanicWhereabouts(day, DAY_HOURS)).toBe('bench');
      expect(mechanicWhereabouts(day, at(13.75))).toBe('bench');
      expect(mechanicWhereabouts(day, at(14))).toBe('road');
      expect(mechanicWhereabouts(day, at(14.25))).toBe('road');
      expect(mechanicWhereabouts(day, 0)).toBe('road');
    }
    // Halves and quarters subtracted from twelve can land a hair above five.
    expect(mechanicWhereabouts(2, at(14) + 1e-12)).toBe('road');
    expect(mechanicAtBench({ day: 4, hoursLeft: at(9) })).toBe(true);
    expect(mechanicOnRoad({ day: 4, hoursLeft: at(15) })).toBe(true);
  });

  it('changes nothing after his night: he is gone at every hour', () => {
    for (const hoursLeft of [DAY_HOURS, at(13), at(14), 0]) {
      expect(mechanicWhereabouts(5, hoursLeft)).toBe('gone');
      expect(mechanicAtBench({ day: 5, hoursLeft })).toBe(false);
      expect(mechanicOnRoad({ day: 5, hoursLeft })).toBe(false);
    }
  });

  it('meets nobody after 14 h: no gift, no bill, and the day is not counted as met', () => {
    const morning = arrive(newGame(7), 13.5);
    expect(morning.meeting).toMatchObject({ neighbor: 'mechanic', first: true });
    expect(morning.state.flags['met:mechanic:1']).toBe(1);
    expect(mechanicInvoice(morning.state).springs + mechanicInvoice(morning.state).scrap).toBeGreaterThan(0);

    const afternoon = arrive(newGame(7), 14);
    expect(afternoon.meeting).toBeNull();
    expect(afternoon.state.flags['met:mechanic:1']).toBeUndefined();
    expect(afternoon.state.flags.bills).toBeUndefined();
    expect(afternoon.state.outing!.trunk).toEqual({ wood: 0, scrap: 0, springs: 0, wire: 0, battery: 0 });
    expect(afternoon.state.outing!.quiet).toBe(true);

    // Coming back the next morning is still the first meeting of that day, with its handover.
    const home = unwrap(arriveHome(unwrap(leaveLocation(afternoon.state)).state)).state;
    const next = startNextDay({ ...home, phase: 'morning' });
    expect(arrive(next, 9).meeting).toMatchObject({ first: true, visit: 1 });
  });

  it('pencils no lot taken while he is out, and stops counting the moment the tow truck leaves', () => {
    const out = arrive(newGame(7), 15).state;
    expect(mechanicInvoice(unwrap(searchSpot(out, 1)).state).supplies).toBe(0);

    // In at 13 h: the first lot is taken at 13 h 30 under his eye, the second at 14 h with nobody at the bench.
    const there = arrive(newGame(7), 13).state;
    const first = unwrap(searchSpot(there, 1)).state;
    expect(mechanicAtBench(first)).toBe(true);
    expect(mechanicInvoice(first).supplies).toBe(1);
    const attempt = unwrap(prepareSearch(first, 3));
    expect(mechanicAtBench(attempt.paid)).toBe(false);
    const second = deserialize(serialize(attempt.graded('clean').state))!;
    expect(mechanicInvoice(second).supplies).toBe(1);
  });

  it('counts the locker and its shells only if collected before the tow truck leaves', () => {
    const attempt = unwrap(prepareSearch(arrive(newGame(7), 13.25).state, 1));
    const early = attempt.graded('clean', undefined, at(14) + 1 / 60);
    expect(mechanicInvoice(early.state).supplies).toBe(1);
    expect(mechanicShellsBilled(early.state)).toBe(early.shells);
    for (const hoursLeft of [at(14), at(14) - 1 / 60]) {
      const late = attempt.graded('clean', undefined, hoursLeft);
      expect(late.state.hoursLeft).toBe(hoursLeft);
      expect(mechanicInvoice(late.state).supplies).toBe(0);
      expect(mechanicShellsBilled(late.state)).toBe(0);
      expect(late.state.outing).toEqual(early.state.outing);
      expect(late.state.rng).toBe(early.state.rng);
    }
  });

  it('still minds his garage from the road: nobody else helps themselves until he is gone for good', () => {
    const searched = (day: number): GameState => ({ ...newGame(11), day, totals: { kills: 0, triggers: 0, searches: 5 } });
    for (const day of [2, 3, 4]) expect(arrive(searched(day), 15).state.encounter).toBeNull();
    expect(arrive(searched(5), 15).state.encounter?.kind).toBe('dispute');
  });

  it('notices the empty place once, the first morning he is met after the moped left', () => {
    const taken = markEpic(markEpic({ ...newGame(7), day: 3 }, 'moped'), 'mopedDay', 2);
    // Out with the tow truck, he has not been met: the line waits for him.
    const away = arrive(taken, 15);
    expect(away.meeting).toBeNull();
    const first = arrive(taken, 9);
    expect(first.meeting?.missesMoped).toBe(true);
    const home = unwrap(arriveHome(unwrap(leaveLocation(first.state)).state)).state;
    const again = arrive(home, 11);
    expect(again.meeting).toMatchObject({ first: false });
    expect(again.meeting?.missesMoped).toBeUndefined();
    const saved = deserialize(serialize(startNextDay({ ...home, phase: 'morning' })))!;
    expect(arrive(saved, 9).meeting).toMatchObject({ first: true });
    expect(arrive(saved, 9).meeting?.missesMoped).toBeUndefined();
    // With the moped still against his wall he has nothing to say about it.
    expect(arrive({ ...newGame(7), day: 3 }, 9).meeting?.missesMoped).toBeUndefined();
  });
});

describe('Gérard and the moped he no longer has', () => {
  it('says where he has asked on a later day than the one he told it, once', () => {
    // Taken on the afternoon of day 2: told on the morning of day 3.
    const told = arrive(mopedTaken(2, 3), 9);
    expect(told.meeting).toMatchObject({ first: true, missesMoped: true });
    expect(told.meeting?.askedRound).toBeUndefined();
    expect(told.state.flags['mechanic:mopedMissed']).toBe(3);
    // Coming back the same morning, he adds nothing.
    const sameDay = arrive(goHome(told.state), 11);
    expect(sameDay.meeting).toMatchObject({ first: false });
    expect(sameDay.meeting?.askedRound).toBeUndefined();

    const dayAfter = arrive(nextMorning(sameDay.state), 9);
    expect(dayAfter.state.day).toBe(4);
    expect(dayAfter.meeting).toMatchObject({ first: true, askedRound: true });
    expect(dayAfter.meeting?.missesMoped).toBeUndefined();
    const again = arrive(deserialize(serialize(goHome(dayAfter.state)))!, 11);
    expect(again.meeting).toMatchObject({ first: false });
    expect(again.meeting?.askedRound).toBeUndefined();
  });

  it('has only the telling when the moped left on the eve of his last day', () => {
    const told = arrive(mopedTaken(3, 4), 9);
    expect(told.meeting).toMatchObject({ first: true, missesMoped: true });
    expect(told.meeting?.askedRound).toBeUndefined();
    const again = arrive(goHome(told.state), 11);
    expect(again.meeting?.missesMoped).toBeUndefined();
    expect(again.meeting?.askedRound).toBeUndefined();
  });

  it('reads the 1 of an earlier save as told on a day nobody kept', () => {
    const old = (day: number, metToday: boolean): GameState => {
      const state = mopedTaken(2, day);
      return { ...state, flags: { ...state.flags, 'mechanic:mopedMissed': 1, ...(metToday && { [`met:mechanic:${day}`]: 1 }) } };
    };
    // Saved the morning he told it: a return that day is not a later morning.
    const sameDay = arrive(old(3, true), 11);
    expect(sameDay.meeting).toMatchObject({ first: false });
    expect(sameDay.meeting?.missesMoped).toBeUndefined();
    expect(sameDay.meeting?.askedRound).toBeUndefined();
    // The next first visit is: he does not tell it again, he says where he has asked, once.
    const later = arrive(nextMorning(sameDay.state), 9);
    expect(later.meeting?.missesMoped).toBeUndefined();
    expect(later.meeting?.askedRound).toBe(true);
    expect(arrive(goHome(later.state), 11).meeting?.askedRound).toBeUndefined();
    expect(mopedAnswersLeft(old(4, false))).toEqual([0, 1]);
  });

  it('answers each question once, in order, across visits and days', () => {
    expect(MOPED_ANSWER_COUNT).toBe(2);
    for (const table of [fr, en]) expect(table.neighbor.mechanic.mopedAnswers).toHaveLength(MOPED_ANSWER_COUNT);
    // Gone, but he has not said so yet: there is nothing to ask him about.
    const before = mopedTaken(2, 3);
    expect(mopedAnswersLeft(before)).toEqual([]);
    expect(recordMopedAnswer(before)).toBe(before);

    const told = arrive(before, 9).state;
    expect(mopedAnswersLeft(told)).toEqual([0, 1]);
    const one = recordMopedAnswer(told);
    expect(one.hoursLeft).toBe(told.hoursLeft);
    expect(mopedAnswersLeft(one)).toEqual([1]);
    // The second is kept for a return the same day, or for the day after.
    expect(mopedAnswersLeft(arrive(goHome(one), 11).state)).toEqual([1]);
    const dayAfter = arrive(nextMorning(one), 9).state;
    expect(mopedAnswersLeft(dayAfter)).toEqual([1]);
    const two = recordMopedAnswer(dayAfter);
    expect(mopedAnswersLeft(two)).toEqual([]);
    expect(recordMopedAnswer(two)).toBe(two);
    expect(mopedAnswersLeft(deserialize(serialize(two))!)).toEqual([]);
  });

  it('has nothing to say or to answer while the moped stands against his wall', () => {
    for (const day of [2, 3, 4]) {
      const visit = arrive({ ...newGame(7), day }, 9);
      expect(visit.meeting).toMatchObject({ first: true });
      expect(visit.meeting?.missesMoped).toBeUndefined();
      expect(visit.meeting?.askedRound).toBeUndefined();
      expect(visit.state.flags['mechanic:mopedMissed']).toBeUndefined();
      expect(mopedAnswersLeft(visit.state)).toEqual([]);
      expect(recordMopedAnswer(visit.state)).toBe(visit.state);
    }
  });

  it('keeps every word for his bench: on the road nothing is said, and nothing is used up', () => {
    // Not told yet: the telling waits for a morning.
    const untold = arrive(mopedTaken(2, 3), 15);
    expect(untold.meeting).toBeNull();
    expect(untold.state.flags['mechanic:mopedMissed']).toBeUndefined();
    expect(mopedAnswersLeft(untold.state)).toEqual([]);
    // Told the day before: where he has asked waits for a morning too.
    const told = nextMorning(arrive(mopedTaken(2, 3), 9).state);
    const afternoon = arrive(told, 15);
    expect(afternoon.meeting).toBeNull();
    expect(afternoon.state.flags['mechanic:mopedAskedRound']).toBeUndefined();
    expect(arrive(told, 9).meeting?.askedRound).toBe(true);
  });
});
