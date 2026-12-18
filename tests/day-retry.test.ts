import { expect, it } from 'vitest';
import { boltsLeft, QUIVER } from '../src/core/crossbow';
import { LOCATIONS } from '../src/core/data/locations';
import { epicFlag } from '../src/core/epics';
import { newGame } from '../src/core/game';
import type { GameState } from '../src/core/types';
import { lostNight, replayState } from '../src/scenes/day-retry';

const game = newGame(23);
const day: GameState = {
  ...game, day: 5, flags: { 'epic.moped': 1, 'crossbow:found': 1 },
  locations: { ...game.locations, garage: { ...game.locations.garage,
    searched: [LOCATIONS.garage.spots.findIndex(spot => spot.key === 'crossbow')] } },
};
const heard = { 'beat:arrival:chief': 1, 'herd:roadLine': 1, 'ebb.heard': 3 };
const note = { id: 'ink.42', day: 5, night: true, words: 'Réparer la porte.' };
const lost: GameState = {
  ...day, phase: 'lost', fate: null,
  flags: { ...day.flags, ...heard, 'epic.spent': 1, 'crossbow:shot': 2 },
  journal: [note, { id: 'future', day: 5, night: true }],
};

it('offers the same retry rules for all four ways of losing the house', () => {
  for (const fate of [null, 'outside', 'charred', 'werewolves'] as const) {
    expect(lostNight({ ...lost, fate })).toBe(true);
  }
  expect(lostNight({ ...lost, fate: 'bled' })).toBe(false);
  expect(lostNight({ ...lost, phase: 'held' })).toBe(false);
});

it('remembers the lines and ammunition already used on a retry at dusk without changing the saved point', () => {
  const snapshot = { ...day, phase: 'night' as const, hoursLeft: 0 };
  const dusk = replayState({ moment: 'night', state: snapshot }, lost);
  expect(dusk.flags).toMatchObject(heard);
  expect(epicFlag(dusk, 'spent')).toBe(1);
  expect(boltsLeft(dusk)).toBe(QUIVER - 2);
  expect(dusk.journal).toEqual([note]);
  expect(epicFlag(snapshot, 'spent')).toBe(0);
  expect(boltsLeft(snapshot)).toBe(QUIVER);
});

it('remembers spoken lines when replaying the lost day but allows planning with the original supplies', () => {
  for (const moment of ['morning', 'outing'] as const) {
    const replay = replayState({ moment, state: day }, lost);
    expect(replay.flags).toMatchObject(heard);
    expect(epicFlag(replay, 'spent')).toBe(0);
    expect(boltsLeft(replay)).toBe(QUIVER);
    expect(replay.journal).toEqual([note]);
  }
});

it('takes only handwritten notes to a previous night, a story choice or a day before an unrelated death', () => {
  for (const replay of [
    replayState({ moment: 'night', state: { ...day, phase: 'night', day: 4 } }, lost),
    replayState({ moment: 'chapter', state: { ...day, phase: 'morning' } }, lost),
    replayState({ moment: 'morning', state: day }, { ...lost, fate: 'lift' }),
  ]) {
    expect(replay.flags).toEqual(day.flags);
    expect(replay.journal).toEqual([note]);
  }
});
