import { describe, expect, it } from 'vitest';
import { LOCATIONS, type SearchSpot } from '../src/core/data/locations';
import { PUZZLE_CURVE, PUZZLE_LEVELS } from '../src/core/difficulty';
import { FREE_TRIPS, Reach, REACH, REACH_FUMBLE, REACH_THINGS, type ReachEvent, type ReachShape } from '../src/core/reach';
import { createRng } from '../src/core/rng';
import { scavengeEn } from '../src/i18n/scavenge-en';
import { scavengeFr } from '../src/i18n/scavenge-fr';

const FRAME = 1 / 60;
const SEEDS = Array.from({ length: 200 }, (_, seed) => seed);
/** A gap between two blows longer than this is heard as the long pause. */
const LONG_GAP = 1.6;

/** Says every frame, from what it has seen and heard so far, whether the hand should be going in. */
type Player = (events: readonly ReachEvent[], now: number, reach: Reach) => boolean;
interface Run { readonly end: 'out' | 'caught' | 'never'; readonly minutes: number; readonly seconds: number }

function play(shape: ReachShape, seed: number, player: Player): Run {
  const reach = new Reach(createRng(seed), shape);
  let events: ReachEvent[] = [];
  let minutes = 0;
  for (let frame = 0; frame < 60 * 60; frame++) {
    const seconds = frame * FRAME;
    if (player(events, seconds, reach)) reach.reach();
    else reach.release();
    events = reach.update(FRAME);
    if (events.includes('under')) minutes += reach.toll;
    if (events.includes('caught')) return { end: 'caught', minutes, seconds };
    if (reach.brought === REACH_THINGS) return { end: 'out', minutes, seconds };
  }
  return { end: 'never', minutes, seconds: 60 };
}

/**
 * Listens until it knows how many blows the beat has, then goes in on the long pause, up to `late` seconds after
 * hearing the blow before it, and draws back `reaction` seconds after closing on something.
 */
function counting(seed: number, late: number, reaction: number): Player {
  const rng = createRng(seed * 7 + 1);
  let last = 0, since: number | null = null, round: number | null = null;
  let go = Infinity, back = Infinity, holding = false;
  return (events, now) => {
    for (const event of events) {
      if (event === 'blow') {
        if (now - last > LONG_GAP) {
          round = since ?? round;
          since = 1;
        } else if (since !== null) since++;
        last = now;
        if (round !== null && since === round) go = now + 0.1 + rng.next() * late;
      }
      if (event === 'grab') back = now + reaction;
    }
    if (now >= go) [holding, go] = [true, Infinity];
    if (now >= back) [holding, back] = [false, Infinity];
    return holding;
  };
}

/** Never counts: in as soon as it lifts, back `reaction` seconds after it gives its start. */
function darting(reaction: number): Player {
  let back = Infinity, holding = true;
  return (events, now) => {
    if (events.includes('lift')) [holding, back] = [true, Infinity];
    if (events.includes('warning') || events.includes('grab')) back = Math.min(back, now + reaction);
    if (now >= back) holding = false;
    return holding;
  };
}

describe.each(PUZZLE_LEVELS)('the reach at level %i', level => {
  const shape = PUZZLE_CURVE[level].reach;
  const share = (player: (seed: number) => Player, won: (run: Run) => boolean): number =>
    SEEDS.filter(seed => won(play(shape, seed, player(seed)))).length / SEEDS.length;

  it('has one long pause in every round, wherever it falls, and never opens on it', () => {
    const places = new Set<number>();
    for (const seed of SEEDS) {
      const reach = new Reach(createRng(seed), shape);
      expect(reach.pauses).toHaveLength(shape.blows);
      const long = reach.pauses.filter(pause => pause === shape.pause);
      expect(long).toHaveLength(1);
      places.add(reach.pauses.indexOf(shape.pause));
      for (const pause of reach.pauses) if (pause !== shape.pause) {
        expect(pause).toBeGreaterThanOrEqual(REACH.short[0]);
        expect(pause).toBeLessThanOrEqual(REACH.short[1]);
      }
      expect(reach.down).toBe(true);
      reach.update(REACH.down + 0.01);
      expect(reach.untilBlow).toBeLessThanOrEqual(REACH.short[1]);
    }
    expect(places.size).toBe(shape.blows);
  });

  it('leaves time to go in and out on the long pause, and on no other', () => {
    // From the lip to the bottom, then back up to it with something in the hand.
    const trip = (1 - REACH.lip) * (REACH.in + REACH.laden);
    expect(shape.pause - trip).toBeGreaterThan(0.75);
    expect(trip).toBeGreaterThan(REACH.short[1]);
  });

  it('always lets whoever counts bring both things out, for nothing and in a fair time', () => {
    const runs = SEEDS.map(seed => play(shape, seed, counting(seed, 0.2, 0.25)));
    expect(runs.every(run => run.end === 'out')).toBe(true);
    expect(runs.every(run => run.minutes === 0)).toBe(true);
    expect(Math.max(...runs.map(run => run.seconds))).toBeLessThan(35);
  });

  it('recognises a repeated long pause at the edge, with enough time left to grab and get out', () => {
    for (const seed of SEEDS) {
      const reach = new Reach(createRng(seed), shape);
      let long = 0;
      for (let item = 1; item <= REACH_THINGS; item++) {
        reach.waitAtEdge();
        for (let f = 0; f < 60 * 20 && !reach.opening; f++) {
          if (reach.update(FRAME).includes('lift') && reach.untilBlow > REACH.short[1]) long++;
        }
        expect([long, reach.opening, reach.trips]).toEqual([item + 1, true, item - 1]);
        // Even at the very end of the cue the player gets time to react to the grip.
        while (reach.opening) reach.update(FRAME);
        reach.reach();
        expect(reach.update((1 - REACH.lip) * REACH.in + 0.26)).toContain('grab');
        reach.release();
        expect(reach.update(REACH.laden)).toContain('out');
      }
      expect([reach.trips, reach.brought]).toEqual([REACH_THINGS, REACH_THINGS]);
    }
  });

  it('can listen ahead safely but always gives the full recognised pause and a real-time retreat', () => {
    for (const seed of SEEDS) {
      const quick = new Reach(createRng(seed), shape);
      quick.listen();
      let heard = 0, real = 0;
      const frame = [1 / 120, 1 / 30, .1][seed % 3]!;
      while (!quick.opening && real < 10) {
        const events = quick.update(frame);
        if (events.includes('lift') && quick.untilBlow > REACH.short[1]) heard++;
        real += frame;
      }
      expect([heard, quick.opening, quick.listening, quick.depth, quick.trips, quick.brought])
        .toEqual([2, true, false, REACH.lip, 0, 0]);
      expect(quick.untilBlow).toBeCloseTo(shape.pause, 1);
      expect(real).toBeLessThan(6.5);
      // Holding Wait cannot spend this opening or put Hugo's fingers under.
      const opening = quick.untilBlow;
      quick.update(0.25);
      expect(quick.untilBlow).toBeCloseTo(opening - 0.25);
      expect(quick.trips).toBe(0);
      quick.reach();
      quick.listen();
      expect(quick.listening).toBe(false);
      expect(quick.update((1 - REACH.lip) * REACH.in + 0.22)).toContain('grab');
      quick.release();
      expect(quick.update(REACH.laden)).toContain('out');
      expect([quick.trips, quick.brought]).toEqual([1, 1]);
    }
  });

  it('catches whoever holds on until it comes down', () => {
    for (const seed of SEEDS) expect(play(shape, seed, () => true).end).toBe('caught');
  });

  it('is no way through for quick hands alone, except on the opening days', () => {
    const through = share(() => darting(0.28), run => run.end === 'out');
    if (level === 0) expect(through).toBe(1);
    else expect(through).toBeLessThan(0.5);
    // Even then it costs more than listening: nobody darts in and out for free on every deal.
    expect(share(() => darting(0.28), run => run.end === 'out' && run.minutes === 0)).toBeLessThan(0.9);
  });

  it('gives its start before every blow', () => {
    for (const seed of SEEDS.slice(0, 40)) {
      const reach = new Reach(createRng(seed), shape);
      let warned = 0;
      for (let frame = 0; frame < 60 * 12; frame++) for (const event of reach.update(FRAME)) {
        if (event === 'warning') warned++;
        if (event === 'blow') {
          expect(warned).toBe(1);
          warned = 0;
        }
      }
    }
  });
});

describe('the hand in a reach', () => {
  const shape = PUZZLE_CURVE[0].reach;
  /** Advances until `event`, holding or not all along. */
  function until(reach: Reach, event: ReachEvent, holding: boolean): ReachEvent[] {
    for (let frame = 0; frame < 60 * 30; frame++) {
      if (holding) reach.reach();
      else reach.release();
      const events = reach.update(FRAME);
      if (events.includes(event)) return events;
    }
    throw new Error(`${event} never happened`);
  }

  it('can wait at the safe edge across several blows and move under only on a second gesture', () => {
    const reach = new Reach(createRng(7), shape);
    reach.waitAtEdge();
    const idle = reach.update(12);
    expect(idle.filter(event => event === 'blow').length).toBeGreaterThan(2);
    expect([reach.waiting, reach.reaching, reach.trips, reach.depth]).toEqual([true, false, 0, REACH.lip]);
    while (reach.down || reach.warning) reach.update(FRAME);
    reach.reach();
    expect(reach.update(FRAME)).toContain('under');
    expect([reach.waiting, reach.reaching, reach.trips]).toEqual([false, true, 1]);
    reach.waitAtEdge();
    expect(reach.waiting).toBe(false);
  });

  it('withdraws from the edge without spending a trip or getting caught', () => {
    const reach = new Reach(createRng(7), shape);
    reach.waitAtEdge();
    reach.update(1);
    reach.release();
    expect(reach.update(1)).not.toContain('caught');
    expect([reach.depth, reach.trips, reach.waiting]).toEqual([0, 0, false]);
  });

  it('leaves the hand at the edge after listening stops early, and never saves the speed-up', () => {
    const reach = new Reach(createRng(7), shape);
    reach.listen();
    reach.update(0.4);
    reach.update(0.2);
    expect(reach.elapsed).toBeCloseTo(0.2 * REACH.listenRate);
    reach.stopListening();
    reach.update(0.2);
    expect(reach.elapsed).toBeCloseTo(0.2);
    expect([reach.waiting, reach.depth, reach.trips]).toEqual([true, REACH.lip, 0]);
    reach.listen();
    reach.release();
    reach.update(0.5);
    expect([reach.listening, reach.waiting, reach.depth]).toEqual([false, false, 0]);
    const restored = new Reach(createRng(7), shape);
    restored.resume(1, 2);
    expect([restored.listening, restored.waiting, restored.brought, restored.trips]).toEqual([false, false, 1, 2]);
  });

  function park(shape: ReachShape): Reach {
    const reach = new Reach(createRng(7), shape);
    reach.waitAtEdge();
    for (let frame = 0; frame < 60 * 20 && !reach.opening; frame++) reach.update(FRAME);
    expect(reach.opening).toBe(true);
    return reach;
  }

  it('warns a laden hand when there is still time to get out, before the vice gives its start', () => {
    const reach = park(PUZZLE_CURVE[2].reach);
    reach.reach();
    for (let frame = 0; frame < 60 * 2 && !reach.lastChance; frame++) reach.update(FRAME);
    expect([reach.lastChance, reach.warning, reach.laden]).toEqual([true, false, true]);
    reach.update(0.2);
    reach.release();
    expect(reach.update(REACH.laden)).toContain('out');
    expect(reach.caught).toBeNull();
  });

  it('recognises a late start even if the player releases the instant they grab', () => {
    const reach = park(shape);
    reach.update(reach.untilBlow - 0.8);
    reach.reach();
    until(reach, 'grab', true);
    reach.release();
    expect(reach.update(REACH.laden)).toContain('caught');
    expect(reach.caught).toBe('late');
  });

  it('distinguishes a short gap, going late, holding on and releasing too late', () => {
    for (const miss of ['short', 'late', 'held', 'slow']) {
      const reach = miss === 'short' ? new Reach(createRng(7), shape) : park(shape);
      if (miss === 'late') reach.update(reach.untilBlow - 0.3);
      reach.reach();
      if (miss === 'slow') {
        reach.update(reach.untilBlow - 0.2);
        expect(reach.laden).toBe(true);
        reach.release();
      }
      expect(reach.update(3)).toContain('caught');
      expect(reach.caught).toBe(miss);
    }
  });

  it('waits at the lip while the thing is down, and goes no further', () => {
    const reach = new Reach(createRng(3), shape);
    reach.reach();
    reach.update(REACH.down * 0.98);
    expect(reach.down).toBe(true);
    expect(reach.depth).toBeCloseTo(REACH.lip);
    expect(reach.trips).toBe(0);
    until(reach, 'under', true);
    expect(reach.trips).toBe(1);
  });

  it('is not caught at the lip, however long it waits there', () => {
    const reach = new Reach(createRng(3), shape);
    let blows = 0;
    while (blows < 8) {
      // Held only while it is down: the hand never goes past the lip.
      if (reach.down) reach.reach();
      else reach.release();
      const events = reach.update(FRAME);
      expect(events).not.toContain('caught');
      if (events.includes('blow')) blows++;
    }
    expect(reach.brought).toBe(0);
  });

  it('charges for trips past the ones it allows, whatever came of them', () => {
    const reach = new Reach(createRng(5), shape);
    reach.resume(1, FREE_TRIPS - 1);
    until(reach, 'under', true);
    expect([reach.trips, reach.toll]).toEqual([FREE_TRIPS, 0]);
    reach.release();
    reach.update(0.05);
    until(reach, 'lift', false);
    until(reach, 'under', true);
    expect([reach.trips, reach.toll]).toEqual([FREE_TRIPS + 1, REACH_FUMBLE.minutesPerTrip]);
  });

  it('plays the same at any frame rate', () => {
    const outcome = (frame: number) => {
      const reach = new Reach(createRng(11), shape);
      const seen: ReachEvent[] = [];
      for (let step = 0; step < Math.round(12 / frame); step++) seen.push(...reach.update(frame));
      return seen.join();
    };
    expect(outcome(1 / 20)).toBe(outcome(1 / 60));
    expect(outcome(1 / 144)).toBe(outcome(1 / 60));
  });

  it('comes back from a saved search drawn back, with what was already out', () => {
    const reach = new Reach(createRng(2), shape);
    reach.resume(1, 2);
    expect([reach.brought, reach.trips, reach.depth, reach.laden]).toEqual([1, 2, 0, false]);
  });
});

describe('where a reach is played', () => {
  const spots = Object.entries(scavengeFr.spots).flatMap(([place, book]) => Object.entries(book).map(([key, puzzle]) => ({ place: place as keyof typeof LOCATIONS, key, puzzle })));

  it('always has as many kinds of loot to bring out as the hand makes trips, in both languages', () => {
    const played = spots.filter(({ puzzle }) => puzzle.kind === 'reach');
    expect(played).toHaveLength(5);
    for (const { place, key, puzzle } of played) {
      const spot: SearchSpot = LOCATIONS[place].spots.find(each => each.key === key)!;
      expect(Object.keys(spot.loot).length + (spot.shells ? 1 : 0), key).toBe(REACH_THINGS);
      expect((scavengeEn.spots[place] as Record<string, unknown>)[key]).toMatchObject({ kind: 'reach', trap: puzzle.kind === 'reach' ? puzzle.trap : '' });
    }
  });
});
