import { expect, it } from 'vitest';
import { CURTAIN_DELAY, DIVE, GARDENS, GATE_SECONDS, gardenDawn, GardenEscort, HEARD_SECONDS, RETREAT, WALK_SPEED, WARNING_SECONDS } from '../src/core/garden-escort';
import { epicFlag, GARDEN_NIGHT, markEpic } from '../src/core/epics';
import { concludeNight, newGame, startNight } from '../src/core/game';
import { NightSim } from '../src/core/night';
import { deserialize, serialize } from '../src/core/save';
import { discoveredEvidence } from '../src/scenes/scene-evidence';

const TICK = 1 / 60;
const run = (game: GardenEscort, seconds: number) => { for (let i = 0; i < Math.round(seconds / TICK); i++) game.step(TICK); };
/** The same instant of the same crossing, to play two ways. */
const fork = (game: GardenEscort): GardenEscort =>
  Object.assign(Object.create(GardenEscort.prototype) as GardenEscort, game, { lure: [...game.lure], drawn: [...game.drawn] });
/** The escort at `position` in a garden, holding still, as if he had walked there unheard. */
function standing(garden: number, position: number, lamp = true) {
  const game = new GardenEscort(lamp, 0, garden);
  game.position = position;
  return game;
}
/** Bring their rounds forward until `ready`: he holds still meanwhile. */
function waitFor(game: GardenEscort, ready: () => boolean, limit = 60) {
  for (let i = 0; i < limit / TICK && !ready(); i++) game.step(TICK);
  expect(ready()).toBe(true);
}

/** Show the signal now, take it away at `target` (a wicket needs no stopping): was a single step of his heard? */
function dash(from: GardenEscort, target: number) {
  const game = fork(from);
  const exit = target >= game.layout.length;
  let silent = true;
  game.signal();
  for (let i = 0; i < 40 / TICK; i++) {
    if (!exit && game.advance && game.position >= target - (game.lamp ? 0 : CURTAIN_DELAY * WALK_SPEED)) game.signal();
    const before = game.alert;
    const event = game.step(TICK);
    if (game.alert > before || game.backing) silent = false;
    if (event === 'caught') return { reached: false, silent: false };
    if (event === 'wicket') return { reached: true, silent };
    if (!game.advance && !game.walking) {
      // Settled: one of them may still walk onto a man who stopped short of his shelter.
      for (let rest = 0; rest < 1.5 / TICK; rest++) {
        const held = game.alert;
        if (game.step(TICK) === 'caught') return { reached: false, silent: false };
        if (game.alert > held || game.backing) silent = false;
      }
      return { reached: true, silent: silent && game.hidden };
    }
  }
  return { reached: false, silent: false };
}

/** Seconds of one round during which leaving `from` for `target` is silent, as the longest unbroken stretch. */
function widestWindow(garden: number, from: number, target: number, lamp: boolean) {
  const game = standing(garden, from, lamp);
  const round = Math.max(...GARDENS[garden]!.prowlers.map(p => 2 * ((p.to - p.from) / p.speed + p.rest)));
  let widest = 0, open = 0;
  // Two rounds, so that a window astride the start of one is measured whole.
  for (let t = 0; t < 2 * round; t += .05) {
    open = dash(game, target).silent ? open + .05 : 0;
    widest = Math.max(widest, open);
    run(game, .05);
  }
  return Math.min(widest, round);
}

/** A player who reads the rounds: he leaves a shelter only for a dash that will not be heard, `late` seconds after it opens. */
function guide(lamp: boolean, seed: number, late: number) {
  const game = new GardenEscort(lamp, seed);
  let target = 0, open = 0, tick = 0, heard = false, seconds = 0;
  while (game.outcome === 'playing' && seconds < 240) {
    if (game.mode === 'path') {
      if (game.advance) {
        if (target < game.layout.length && game.position >= target - (lamp ? 0 : CURTAIN_DELAY * WALK_SPEED)) game.signal();
      } else if (game.hidden && ++tick % 12 === 0) {
        const [near, far] = game.layout.cover;
        const next = [game.layout.length, far - .5, near + .7].find(spot => spot > game.position + 1 && dash(game, spot).silent);
        open = next === undefined ? 0 : open + 12 * TICK;
        if (next !== undefined && open >= late) { target = next; open = 0; game.signal(); }
      }
    }
    const before = game.alert;
    game.step(TICK);
    heard ||= game.alert > before;
    seconds += TICK;
  }
  return { outcome: game.outcome, strikes: game.strikes, heard, seconds };
}

it('opens the first camera on a clear run to the hedge, with him hidden behind the gatepost', () => {
  const game = new GardenEscort(true, 12345);
  expect(game.hidden).toBe(true);
  expect(game.inEarshot).toBe(false);
  expect(dash(game, game.layout.cover[0] + .7).silent).toBe(true);
  // Whatever the run's seed, the first garden starts on the same moment of the round.
  expect(new GardenEscort(true, 3).prowlerAt(0)).toBe(game.prowlerAt(0));
});

it('hears a man who moves inside their hearing, never one who holds still in cover', () => {
  const game = standing(0, 9);
  waitFor(game, () => Math.abs(game.prowlerAt(0) - 9) < .5);
  // One of them is walking over the very spot: the hedge hides him as long as he does not move.
  run(game, 1);
  expect(game.hidden).toBe(true);
  expect(game.inEarshot).toBe(true);
  expect(game.alert).toBe(0);
  game.signal();
  run(game, HEARD_SECONDS / 2);
  expect(game.heard).toBe(true);
  expect(game.noiseLevel).toBeCloseTo(.5, 1);
  // Taking the signal away in time saves him: still again in the hedge, what they had of him fades.
  game.signal();
  run(game, 3);
  expect(game.strikes).toBe(0);
  expect(game.alert).toBe(0);
});

it('warns before his steps reach their hearing, and sooner with the curtain by its delay', () => {
  for (const lamp of [true, false]) {
    const game = standing(1, 0, lamp);
    waitFor(game, () => game.prowlerAt(0) < 9 && game.facing(0) < 0);
    expect(game.closingIn).toBe(false);
    game.signal();
    let warned = 0;
    for (let i = 0; i < 10 / TICK && !game.heard; i++) {
      game.step(TICK);
      if (game.closingIn) warned += TICK;
    }
    expect(game.heard).toBe(true);
    // The curtain's warning comes its own delay earlier, so the time to answer it is the lamp's.
    const lead = WARNING_SECONDS + (lamp ? 0 : CURTAIN_DELAY);
    expect(warned).toBeGreaterThan(lead - .1);
    expect(warned).toBeLessThan(lead + .1);
  }
});

it('says when a hidden man must wait: a step now would be heard before the warning could help', () => {
  const game = standing(0, 9);
  // The hedge has him and nothing is near: the way is his.
  waitFor(game, () => !game.pinned && dash(game, game.layout.length).silent);
  expect(game.closingIn).toBe(false);
  // From the first instant he is pinned until it has gone by, a signal is heard or warned of at once.
  waitFor(game, () => game.pinned);
  expect(game.hidden).toBe(true);
  expect(game.closingIn).toBe(false);
  const tried = fork(game);
  tried.signal();
  tried.step(TICK);
  expect(tried.closingIn || tried.heard).toBe(true);
  waitFor(game, () => game.inEarshot);
  expect(game.pinned).toBe(true);
});

it('takes the last stride into his cover when told to stop just short of it', () => {
  const [hedge] = GARDENS[0]!.cover;
  const short = standing(0, hedge - DIVE + .1);
  short.signal();
  short.step(TICK);
  short.signal();
  run(short, 1);
  expect(short.walking).toBe(false);
  expect(short.hidden).toBe(true);
  expect(short.position).toBeGreaterThanOrEqual(hedge);
  expect(short.position).toBeLessThan(hedge + .1);
  // Further out he stops where he is told, in the open.
  const far = standing(0, hedge - DIVE - 1);
  far.signal();
  far.step(TICK);
  far.signal();
  run(far, 1);
  expect(far.walking).toBe(false);
  expect(far.inCover).toBe(false);
  expect(far.position).toBeLessThan(hedge - DIVE);
});

it.each([true, false])('stops at the preview even on short frames and at the edges of the sheet (lamp %s)', lamp => {
  const garden = GARDENS[1]!;
  const [start, end] = garden.cover;
  const lag = lamp ? 0 : CURTAIN_DELAY * WALK_SPEED;
  for (const [at, expected] of [
    [start - DIVE - .01, start - DIVE - .01], [start - DIVE + .01, start],
    [start + .4, start + .4], [end - .01, end - .01], [end + .01, end + .01],
    [garden.length - .3, garden.length],
  ] as const) {
    const game = standing(1, at - lag, lamp);
    game.advance = game.walking = true;
    expect(game.stopPosition).toBeCloseTo(expected);
    game.signal();
    for (let i = 0; i < 120 && game.walking; i++) {
      expect(game.stopPosition).toBeCloseTo(expected);
      game.step(i % 2 ? 1/100 : 1/60);
    }
    expect(game.strikes).toBe(0);
    expect(game.position).toBeCloseTo(expected);
    expect(game.walking).toBe(false);
  }
});

it('cancels a curtain signal before the neighbour sees it and can call off a pending stop', () => {
  const game = new GardenEscort(false, 23);
  game.signal();
  run(game, .15);
  game.signal();
  run(game, .6);
  expect(game.position).toBe(0);
  game.signal();
  run(game, .8);
  game.signal();
  const destination = game.stopPosition;
  run(game, .15);
  game.signal();
  run(game, .6);
  expect(game.position).toBeGreaterThan(destination);
  expect(game.walking).toBe(true);
});

it('delays a curtain signal, and not a lamp', () => {
  const curtain = new GardenEscort(false, 42);
  curtain.signal();
  curtain.step(.2);
  expect(curtain.walking).toBe(false);
  curtain.step(.21);
  expect(curtain.walking).toBe(true);
  const lamp = new GardenEscort(true, 42);
  lamp.signal();
  lamp.step(TICK);
  expect(lamp.walking).toBe(true);
});

it('sends him back to his refuge the first time he is heard out, and he gives up the second', () => {
  const game = standing(0, 9);
  waitFor(game, () => Math.abs(game.prowlerAt(0) - 9) < .5);
  run(game, .1);
  const refuge = game.refuge;
  expect(refuge).toBeCloseTo(game.layout.cover[0] + .8);
  game.position = 12;
  waitFor(game, () => Math.abs(game.prowlerAt(0) - 12) < .5);
  game.signal();
  let event = game.step(TICK);
  for (let i = 0; i < 2 / TICK && event !== 'caught'; i++) event = game.step(TICK);
  expect(event).toBe('caught');
  expect(game.strikes).toBe(1);
  expect(game.mode).toBe('bolt');
  // He runs back, faster than he came, and cannot be signalled on the way.
  game.signal();
  expect(game.advance).toBe(false);
  run(game, 2);
  expect(game.mode).toBe('path');
  expect(game.position).toBeCloseTo(refuge);
  expect(game.outcome).toBe('playing');
  // Whoever heard him went to stand over the noise, and their rounds wait for it.
  expect(game.listening).toBe(true);
  waitFor(game, () => !game.listening && game.lure.every(lure => lure === 0), 20);
  waitFor(game, () => Math.abs(game.prowlerAt(0) - game.position) < .5);
  game.signal();
  for (let i = 0; i < 2 / TICK && game.strikes < 2; i++) game.step(TICK);
  expect(game.strikes).toBe(2);
  expect(game.outcome).toBe('playing');
  run(game, 2);
  expect(game.outcome).toBe('fled');
});

it('keeps their rounds on one clock: a noise holds it, so the pattern never drifts', () => {
  const quiet = standing(0, 9);
  const noisy = standing(0, 9);
  // One of them two and a half metres up the lane, walking away.
  const passed = (game: GardenEscort) => () => game.prowlerAt(0) - 9 > 2.4 && game.prowlerAt(0) - 9 < 2.6 && game.facing(0) > 0;
  waitFor(quiet, passed(quiet));
  waitFor(noisy, passed(noisy));
  noisy.signal();
  run(noisy, .3);
  noisy.signal();
  const heardAt = noisy.beat;
  expect(noisy.lure[0]).not.toBe(0);
  // It leaned towards the noise, stands listening, then walks back to where its round had it.
  run(noisy, 1);
  expect(noisy.beat).toBe(heardAt);
  waitFor(noisy, () => noisy.beat > heardAt, 20);
  expect(noisy.lure[0]).toBe(0);
  run(quiet, noisy.beat - quiet.beat);
  expect(noisy.prowlerAt(0)).toBeCloseTo(quiet.prowlerAt(0), 5);
});

it('gives ground in silence to one walking at him in the open, as far as his shelter', () => {
  // Past the washing with one of them coming back up the lane: nothing hides him there.
  const game = standing(1, 10.5);
  waitFor(game, () => game.prowlerAt(0) > 17);
  game.position = 15;
  // The warning comes while it still stands at the end of its round, a moment before it swings back.
  waitFor(game, () => game.closingIn);
  expect(game.backing).toBe(false);
  run(game, 1.6);
  expect(game.facing(0)).toBe(-1);
  expect(game.backing).toBe(true);
  expect(game.position).toBeLessThan(15);
  // He keeps his distance from it, give or take the step it has just taken.
  expect(game.prowlerAt(0) - game.position).toBeCloseTo(RETREAT, 1);
  expect(game.alert).toBe(0);
  // The washing takes him in: it walks over him, and he has lost the ground between.
  run(game, 4);
  expect(game.backing).toBe(false);
  expect(game.hidden).toBe(true);
  expect(game.position).toBeCloseTo(game.layout.cover[1], 1);
  expect(game.strikes).toBe(0);
});

it('lets one that comes from behind walk onto a man standing in the open', () => {
  const game = standing(1, 15);
  waitFor(game, () => game.prowlerAt(0) > 12 && game.prowlerAt(0) < 13.5 && game.facing(0) > 0);
  let event = game.step(TICK);
  for (let i = 0; i < 6 / TICK && event !== 'caught'; i++) {
    event = game.step(TICK);
    expect(game.backing).toBe(false);
  }
  expect(event).toBe('caught');
});

it('can be crossed without a sound by reading the rounds, lamp or curtain, whatever the run', () => {
  for (const lamp of [true, false]) {
    for (let seed = 0; seed < 5; seed++) {
      for (const late of [.2, 1]) {
        const crossing = guide(lamp, seed, late);
        expect(crossing).toMatchObject({ outcome: 'home', strikes: 0, heard: false });
        expect(crossing.seconds).toBeLessThan(120);
      }
    }
  }
});

it('never lets a man through who is not told to stop', () => {
  for (const lamp of [true, false]) {
    for (let seed = 0; seed < 5; seed++) {
      const game = new GardenEscort(lamp, seed);
      for (let i = 0; i < 60 / TICK && game.outcome === 'playing'; i++) {
        if (!game.advance) game.signal();
        game.step(TICK);
      }
      expect(game.outcome).toBe('fled');
      expect(game.garden).toBe(0);
    }
  }
});

it('opens each way out once a round, wide enough to be read: generous at the hedge, tighter at the greenhouse', () => {
  // Seconds during which leaving is silent, with the lamp and with the curtain's delay.
  const widths = (from: (garden: number) => number, to: (garden: number) => number) =>
    GARDENS.map((_, garden) => Math.min(widestWindow(garden, from(garden), to(garden), true), widestWindow(garden, from(garden), to(garden), false)));
  const entry = widths(() => 0, garden => GARDENS[garden]!.cover[0] + .7);
  const exit = widths(garden => GARDENS[garden]!.cover[0] + .7, garden => GARDENS[garden]!.length);
  const deepExit = widths(garden => GARDENS[garden]!.cover[1] - .5, garden => GARDENS[garden]!.length);
  // From the wicket to the cover: at least four seconds in every garden.
  for (const width of entry) expect(width).toBeGreaterThan(4);
  // From the near end of the cover to the next wicket: never under two seconds, the game's shortest.
  for (const width of exit) expect(width).toBeGreaterThan(2);
  // Going deeper into the cover first always buys a wider one.
  deepExit.forEach((width, garden) => expect(width).toBeGreaterThan(exit[garden]! + 1));
  expect(exit[2]!).toBeLessThan(exit[0]!);
  expect(deepExit[0]!).toBeGreaterThan(10);
});

it('passes a wicket on a look back at the window, then the next camera takes him', () => {
  const game = standing(0, GARDENS[0]!.length - .1);
  game.step(.5);
  game.signal();
  expect(game.signalTime).toBe(.5);
  expect(game.signalPosition).toBe(game.position);
  expect(game.step(.05)).toBe('wicket');
  expect(game.mode).toBe('gate');
  expect(game.signalTime).toBe(-Infinity);
  expect(game.advance).toBe(false);
  // A signal given at the latch is not carried into the next garden.
  game.signal();
  expect(game.advance).toBe(false);
  let event = game.step(TICK);
  for (let i = 0; i < 2 / TICK && event !== 'next'; i++) event = game.step(TICK);
  expect(event).toBe('next');
  expect(game.time).toBe(0);
  expect(game.garden).toBe(1);
  game.signal();
  expect(game.signalTime).toBe(0);
  expect(game.signalPosition).toBe(0);
  // The last wicket is his own door.
  const last = standing(GARDENS.length - 1, GARDENS.at(-1)!.length - .05);
  last.signal();
  expect(last.step(.05)).toBe('wicket');
  run(last, GATE_SECONDS + .1);
  expect(last.outcome).toBe('home');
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
