import { describe, expect, it } from 'vitest';
import { albumPrints, calls, checkMix, hallAction, hallOpen, remember, remembers } from '../src/core/band';
import { LOCATIONS } from '../src/core/data/locations';
import { markEpic } from '../src/core/epics';
import { leaveLocation, newGame, travelTo } from '../src/core/game';
import { deserialize, serialize } from '../src/core/save';
import { makeNoise, NOISE_PER_LOST_SEARCH, streetNoise } from '../src/core/street-noise';
import type { GameState } from '../src/core/types';

function visit(): GameState {
  const result = travelTo({ ...newGame(542), day: 4 }, 'townhall');
  if (!result.ok) throw new Error('Town hall should open on Wednesday');
  return { ...result.value.state, encounter: null };
}

describe('the kitchen window', () => {
  it('keeps the original message but only calls back if the Cook reached home', () => {
    const start = newGame(16);
    const home = markEpic(start, 'neighbor');
    expect(calls(start)).toEqual(['message']);
    expect(calls({ ...start, day: 2 })).toEqual(['message']);
    expect(calls({ ...start, day: 3 })).toEqual(['pane', 'message']);
    expect(calls({ ...home, day: 4 })).toEqual(['thanks', 'pane', 'message']);
    expect(calls({ ...home, day: 6 })).toEqual(['convoy', 'thanks', 'pane', 'message']);
    expect(calls({ ...home, day: 7 })[0]).toBe('dance');
    expect(calls({ ...markEpic(start, 'gardenWalk', 2), day: 7 })).toEqual(['convoy', 'pane', 'message']);
  });

  it('requires hearing the longer callback before recording its last clue on an older save', () => {
    const old = markEpic({ ...newGame(4), day: 5 }, 'band.thanks', 3);
    expect(remembers(old, 'flour')).toBe(false);
    const heard = remember(old, 'thanks');
    expect(heard.flags['epic.band.thanks']).toBe(3);
    expect(heard.flags['epic.band.flour']).toBe(5);
    expect(remember(heard, 'thanks')).toBe(heard);
  });

  it('builds the prints from this run only and ends on the four friends', () => {
    const start = newGame(5);
    const player = remember({ ...start, flags: { 'met:chief:6': 1, 'road:mail': 1 }, shed: 'freed' }, 'fair');
    expect(albumPrints(remember(player, 'mix'))).toEqual([0, 2, 3, 5, 7, 8]);
    expect(albumPrints(markEpic({ ...start, shed: 'finished' }, 'fourthKnock'))).toEqual([0, 3, 8]);
    expect(albumPrints(start)).toEqual([0, 8]);
  });
});

describe('the village hall', () => {
  it('requires all three strips and recognises feedback on any one of them', () => {
    expect(checkMix([3, 2, 4])).toBe('tape');
    expect(checkMix([2, 3, 4])).toBe('unbalanced');
    expect(checkMix([3, 5, 4])).toBe('feedback');
  });

  it('keeps a ticket home and never charges twice, even on reload', () => {
    const s = { ...visit(), hoursLeft: LOCATIONS.townhall.travelHours + .75 };
    const tape = hallAction(s, 'mix');
    const loaded = deserialize(serialize(tape))!;
    expect(remembers(loaded, 'mix')).toBe(true);
    expect(hallAction(loaded, 'mix')).toBe(loaded);
    const rig = hallAction(loaded, 'lights');
    expect(remembers(rig, 'lights')).toBe(true);
    expect(rig.hoursLeft).toBe(LOCATIONS.townhall.travelHours);
    expect(hallAction(rig, 'feedback')).toBe(rig);
    const home = leaveLocation(rig);
    expect(home.ok && home.value.state.hoursLeft).toBe(0);
  });

  it.each(['mix','lights','feedback'] as const)('reserves the exact trip at the limit of %s', action => {
    const travel = LOCATIONS.townhall.travelHours;
    const s = { ...visit(), hoursLeft: travel + (action === 'mix' ? .25 : .5) };
    const close = { ...s, hoursLeft: s.hoursLeft - 1e-12 };
    const late = { ...s, hoursLeft: s.hoursLeft - 1 / 60 };
    expect(hallAction(close, action).hoursLeft).toBe(travel);
    expect(hallAction(late, action)).toBe(late);
    expect(streetNoise(late)).toBe(0);
    expect(leaveLocation(hallAction(s, action)).ok).toBe(true);
  });

  it('loses half an hour and closes the hall until tomorrow after a loud take', () => {
    const s = visit();
    const loud = hallAction(s, 'feedback');
    expect(loud.hoursLeft).toBe(s.hoursLeft - .5);
    expect(loud.outing?.quiet).toBe(false);
    expect(streetNoise(loud)).toBe(1);
    expect(hallAction(loud, 'lights')).toBe(loud);
    expect(hallOpen(deserialize(serialize(loud))!)).toBe(false);
    expect(hallOpen({ ...loud, day: 5 })).toBe(true);
    expect(leaveLocation(loud).ok).toBe(true);
  });

  it('cannot spend time from home, before opening, or with only the drive left', () => {
    const s = visit();
    const noSearches = makeNoise(s, LOCATIONS.townhall.spots.length * NOISE_PER_LOST_SEARCH);
    for (const blocked of [newGame(5), noSearches, { ...s, day: 3 }, { ...s, hoursLeft: LOCATIONS.townhall.travelHours }]) {
      expect(hallAction(blocked, 'mix')).toBe(blocked);
      expect(hallAction(blocked, 'feedback')).toBe(blocked);
    }
  });
});
