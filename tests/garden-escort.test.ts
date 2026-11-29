import { expect, it } from 'vitest';
import { gardenDawn, GardenEscort } from '../src/core/garden-escort';
import { epicFlag, GARDEN_NIGHT, markEpic } from '../src/core/epics';
import { concludeNight, newGame, startNight } from '../src/core/game';
import { NightSim } from '../src/core/night';
import { deserialize, serialize } from '../src/core/save';
import { discoveredEvidence } from '../src/scenes/scene-evidence';

it('predicts the approaching gaze using the remaining curtain delay', () => {
  for (const alreadyWalking of [false, true]) {
    const game = new GardenEscort(false, 0);
    game.position = 9.79;
    game.time = 1.92;
    game.walking = game.advance = alreadyWalking;
    game.signal();
    const warning = game.closingIn;
    expect(game.watched).toBe(false);
    expect(warning).toBe(true);
    for (let i = 0; i < 55; i++) game.step(.01);
    expect(warning).toBe(game.watched);
  }
});

it('keeps the walker safe while crouched, and delays a curtain signal', () => {
  const garden = new GardenEscort(false, 42);
  garden.position = garden.patrolAt(0);
  for (let i = 0; i < 60; i++) garden.step(1 / 60);
  expect(garden.alert).toBe(0);
  garden.signal();
  garden.step(.2);
  expect(garden.walking).toBe(false);
  garden.step(.21);
  expect(garden.walking).toBe(true);
});

it('can reach the kitchen by reading the patrols, even with an improvised signal', () => {
  for (const lamp of [true, false]) {
    const game = new GardenEscort(lamp, 42);
    for (let i = 0; i < 18000 && game.outcome === 'playing'; i++) {
      if (game.watched === game.advance) game.signal();
      game.step(1 / 60);
    }
    expect(game.outcome).toBe('home');
    expect(game.garden).toBe(2);
  }
});

it('costs a warning when seen moving and ends after the second sighting', () => {
  const game = new GardenEscort(true, 0);
  for (let scare = 0; scare < 2; scare++) {
    game.signal();
    for (let i = 0; i < 70 && game.strikes === scare; i++) {
      game.position = 4.5;
      game.time = game.layout.patrols[0].period * (0.75 - game.layout.patrols[0].phase);
      game.step(1 / 60);
    }
  }
  expect(game.outcome).toBe('fled');
});

it('anchors the acknowledgement to the signal and releases the pose at the next gate', () => {
  const game = new GardenEscort(true, 42);
  game.position = game.layout.length - .1;
  game.step(.5);
  game.signal();
  expect(game.signalTime).toBe(.5);
  expect(game.signalPosition).toBe(game.position);
  expect(game.step(.05)).toBe('next');
  expect(game.signalTime).toBe(-Infinity);
  expect(game.advance).toBe(false);
  game.signal();
  expect(game.signalTime).toBe(0);
  expect(game.signalPosition).toBe(0);
});

const mark = (flags: Record<string, number>) => Object.entries(flags).reduce((state, [key, value]) => markEpic(state, key, value), newGame(7));

it('shows the house across the street at the dawn after the escort night only', () => {
  const home = mark({ gardenNight: GARDEN_NIGHT, neighbor: 1, gardenWalk: 1 });
  expect(gardenDawn(home, GARDEN_NIGHT)).toBe('home');
  expect(gardenDawn(home, GARDEN_NIGHT + 1)).toBeUndefined();
  expect(gardenDawn(mark({ gardenNight: GARDEN_NIGHT, gardenWalk: 2 }), GARDEN_NIGHT)).toBe('fled');
  expect(gardenDawn(mark({ gardenNight: GARDEN_NIGHT, gardenShut: 1 }), GARDEN_NIGHT)).toBe('shut');
});

it('lets a crossing outrank a refusal left by an abandoned attempt', () => {
  expect(gardenDawn(mark({ gardenNight: GARDEN_NIGHT, gardenShut: 1, gardenWalk: 2 }), GARDEN_NIGHT)).toBe('fled');
  expect(gardenDawn(mark({ gardenNight: GARDEN_NIGHT, gardenShut: 1, gardenWalk: 1, neighbor: 1 }), GARDEN_NIGHT)).toBe('home');
});

it('reads saves from before the refusal was recorded as it always did', () => {
  // Nothing was written when the shutter was closed, so the morning stays silent.
  expect(gardenDawn(newGame(7), GARDEN_NIGHT)).toBeUndefined();
  expect(gardenDawn(newGame(7), 6)).toBeUndefined();
  // Earlier campaigns played the escort on night six and never stored its night.
  expect(gardenDawn(mark({ neighbor: 1 }), 6)).toBe('home');
  expect(gardenDawn(mark({ gardenWalk: 2 }), 6)).toBe('fled');
  expect(gardenDawn(mark({ neighbor: 1 }), GARDEN_NIGHT)).toBeUndefined();
});

it('keeps the refusal until dawn and forgets it when the night is replayed', () => {
  const night = startNight({ ...newGame(54), day: GARDEN_NIGHT });
  if (!night.ok) throw Error('night');
  const shut = markEpic(markEpic(night.value, 'gardenNight', GARDEN_NIGHT), 'gardenShut');
  const retry = deserialize(serialize(shut))!;
  expect(retry).toMatchObject({ phase: 'day', day: GARDEN_NIGHT });
  expect(epicFlag(retry, 'gardenShut')).toBe(0);
  const sim = new NightSim(GARDEN_NIGHT, shut.yard, shut.seed);
  sim.dawnAt = 0;
  sim.step(1 / 60);
  const morning = deserialize(serialize(concludeNight(shut, sim)))!;
  expect(gardenDawn(morning, morning.lastNight!.night)).toBe('shut');
  expect(epicFlag(morning, 'neighbor')).toBe(0);
});

it('writes the open wicket on the window page once the morning entry is opened', () => {
  const pageOf = (flags: Record<string, number>) => discoveredEvidence(mark(flags)).filter(f => f.page === 'photo').map(f => f.text);
  expect(pageOf({ gardenShut: 1 })).toEqual([]);
  expect(pageOf({ gardenShut: 1, 'found.openWicket': 1 })).toEqual(['Son portillon est resté ouvert. Personne n’est passé le fermer.']);
});
