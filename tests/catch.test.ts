import { describe, expect, it } from 'vitest';
import { Catch, catchGap, CATCH_FUMBLE, CATCHES, inBand, NEEDLE_PACE, STEADY_SECONDS } from '../src/core/catch';
import { PUZZLE_CURVE, PUZZLE_LEVELS } from '../src/core/difficulty';
import { createRng } from '../src/core/rng';
import type { CatchMotion } from '../src/core/scavenge';

const FRAME = 1 / 60;
const MOTIONS: readonly CatchMotion[] = ['swing', 'spin'];
const deal = (seed: number, motion: CatchMotion, width = 0.23) => new Catch(createRng(seed), width, motion);
const inside = (game: Catch) => inBand(game.position, game.bands[game.caught]!, game.width);
/** Lets it go by until the next thing to take is inside its band, or out of it. */
function wait(game: Catch, wanted = true): Catch {
  for (let frames = 0; inside(game) !== wanted; frames++) {
    if (frames > 1000) throw Error('it never comes');
    game.update(FRAME);
  }
  return game;
}

describe('the catch', () => {
  it('traces a miss to the nearest edge, even across a wheel’s starting spoke', () => {
    expect(catchGap(.33, .4, .2, 'swing')).toBeCloseTo(.07);
    expect(catchGap(.7, .4, .2, 'swing')).toBeCloseTo(-.1);
    expect(catchGap(.5, .4, .2, 'swing')).toBe(0);
    expect(catchGap(.97, .1, .2, 'spin')).toBeCloseTo(.13);
    expect(catchGap(.03, .7, .2, 'spin')).toBeCloseTo(-.13);
  });

  it.each(MOTIONS)('lights the approaching edge a beat before it counts, even as slow motion ends: %s', motion => {
    const seen = new Set<string>();
    for (let seed = 0; seed < 24; seed++) {
      const game = deal(seed, motion, .16);
      game.steady();
      game.update(0.9);
      for (let frame = 0; frame < 60 * 4; frame++) {
        const edge = game.entering;
        if (!edge) { game.update(FRAME); continue; }
        seen.add(edge);
        expect(game.withinReach).toBe(false);
        if (motion === 'swing') expect(edge).toBe(game.position < game.bands[0] ? 'start' : 'end');
        game.update(.15);
        expect(game.withinReach).toBe(true);
        expect(game.entering).toBeNull();
      }
    }
    expect([...seen].sort()).toEqual(motion === 'spin' ? ['start'] : ['end', 'start']);
  });

  it.each(MOTIONS)('slows one breath then returns to the normal pace even on a long frame: %s', motion => {
    const coarse = deal(6, motion), smooth = deal(6, motion);
    coarse.steady();
    smooth.steady();
    coarse.update(STEADY_SECONDS + 0.25);
    for (let i = 0; i < STEADY_SECONDS * 60; i++) smooth.update(FRAME);
    smooth.update(0.25);
    expect(smooth.position).toBeCloseTo(coarse.position);
    expect(coarse.breathLeft).toBe(0);
    expect(coarse.caught + coarse.empty).toBe(0);
  });

  it.each(MOTIONS)('brakes through the next arc when held on the clack, but never takes it automatically: %s', motion => {
    for (let seed = 0; seed < 80; seed++) {
      const game = deal(seed, motion, .16);
      for (let nth = 0; nth < CATCHES; nth++) {
        const centre = game.bands[nth]! + game.width / 2;
        const support = motion === 'swing' ? 0 : (centre + .5) % 1;
        for (let i = 0; i < 150 && !game.canBrace(support); i++) game.update(FRAME);
        game.steady(support);
        expect(game.braced).toBe(true);
        expect(game.withinReach).toBe(false);
        wait(game);
        game.update(.32);
        expect(game.caught).toBe(nth);
        expect(game.grab()).toBe('caught');
        expect(game.braced).toBe(false);
        game.update(.25);
      }
    }
  });

  it.each(MOTIONS)('integrates the same coasting and brake ramps across long and short frames: %s', motion => {
    const coarse = deal(8, motion), fine = deal(8, motion);
    const at = motion === 'swing' ? 0 : (coarse.bands[0] + coarse.width / 2 + .5) % 1;
    for (const game of [coarse, fine]) {
      for (let i = 0; i < 150 && !game.canBrace(at); i++) game.update(FRAME);
      game.steady(at);
      expect(game.braced).toBe(true);
    }
    for (let i = 0; i < 40; i++) {
      coarse.update(.1);
      for (let n = 0; n < 6; n++) fine.update(FRAME);
      expect(coarse.position).toBeCloseTo(fine.position, 6);
      expect(coarse.breathLeft).toBeCloseTo(fine.breathLeft, 6);
    }
    expect([fine.braced, fine.caught, fine.empty]).toEqual([false, 0, 0]);
  });

  it('lets the player release on the highlighted item, or drop their aim without grabbing', () => {
    const game = deal(14, 'spin');
    const fast = deal(14, 'spin');
    game.steady();
    game.update(0.25);
    fast.update(0.25);
    expect(game.position).not.toBeCloseTo(fast.position);
    game.relax();
    expect([game.caught, game.empty, game.breathLeft]).toEqual([0, 0, 0]);
    wait(game);
    game.steady();
    expect(game.withinReach).toBe(true);
    expect(game.grab()).toBe('caught');
    expect(game.breathLeft).toBe(0);
    expect(wait(game).grab()).toBe('caught');
    expect(game.withinReach).toBe(false);
  });

  it.each(MOTIONS)('gives up its two things to a hand that closes inside the bands: %s', motion => {
    for (let seed = 0; seed < 40; seed++) {
      const game = deal(seed, motion);
      for (let n = 1; n <= CATCHES; n++) {
        expect(wait(game).grab()).toBe('caught');
        expect(game.caught).toBe(n);
      }
      expect([game.done, game.over, game.empty, game.toll]).toEqual([true, false, 0, 0]);
    }
  });

  it('forgives one hand closed on nothing, takes daylight for the next and ends on the last', () => {
    const game = deal(3, 'spin');
    const tolls: number[] = [];
    while (!game.over) {
      expect(['early', 'late']).toContain(wait(game, false).grab());
      tolls.push(game.toll);
    }
    // The one that ends it costs the search itself, and no more on top.
    expect(tolls).toEqual([0, CATCH_FUMBLE.minutesPerGrab, 0]);
    expect([game.empty, game.caught, game.done]).toEqual([CATCH_FUMBLE.last, 0, false]);
  });

  it('keeps count of the empty hands from one thing to the next', () => {
    const game = deal(5, 'swing');
    wait(game, false).grab();
    wait(game).grab();
    expect(wait(game, false).grab()).not.toBe('caught');
    expect([game.caught, game.empty, game.toll]).toEqual([1, 2, CATCH_FUMBLE.minutesPerGrab]);
    expect(wait(game).grab()).toBe('caught');
    expect(game.done).toBe(true);
  });

  it.each(MOTIONS)('says when it comes round, whatever the frame rate: %s', motion => {
    for (const frame of [1 / 144, FRAME, 0.1]) {
      const game = deal(8, motion);
      const rounds = Array.from({ length: Math.round(20 / frame) }, () => game.update(frame)).filter(Boolean).length;
      expect(Math.abs(rounds - 20 * NEEDLE_PACE)).toBeLessThanOrEqual(1);
    }
  });

  it('goes back to a saved attempt with the same deal, and to no attempt that could not be under way', () => {
    const saved = deal(12, 'swing');
    expect(saved.resume(1, 2)).toBe(true);
    expect([saved.caught, saved.empty, saved.done, saved.over]).toEqual([1, 2, false, false]);
    expect(saved.bands).toEqual(deal(12, 'swing').bands);
    expect(wait(saved).grab()).toBe('caught');
    for (const [caught, empty] of [[0, 0], [CATCHES, 0], [0, CATCH_FUMBLE.last], [1, CATCH_FUMBLE.last]] as const) {
      const fresh = deal(12, 'swing');
      expect(fresh.resume(caught, empty)).toBe(false);
      expect([fresh.caught, fresh.empty]).toEqual([0, 0]);
    }
  });
});

describe('the hand it takes', () => {
  /** Aims at the middle of the band, and presses `late` seconds after it on average, give or take `unsteady`. */
  function play(seed: number, motion: CatchMotion, width: number, late: number, unsteady: number): Catch {
    const game = deal(seed, motion, width), chance = createRng(seed + 1000);
    const bell = (): number => (Array.from({ length: 12 }, () => chance.next()).reduce((a, b) => a + b) - 6) * unsteady;
    const step = 1 / 240;
    while (!game.done && !game.over) {
      const middle = game.bands[game.caught]! + width / 2;
      const nears = (): boolean => Math.abs(game.position - middle) <= step * NEEDLE_PACE;
      for (let t = 0; t < 0.4 || !nears(); t += step) game.update(step);
      // A hand that comes down early does so on the next pass: a whole turn on, or a whole swing and back.
      const wait = late + bell() + (motion === 'spin' ? 1 : 2) / NEEDLE_PACE;
      for (let t = 0; t < wait; t += step) game.update(step);
      game.grab();
    }
    return game;
  }
  const share = (motion: CatchMotion, width: number, late: number, unsteady: number): number =>
    Array.from({ length: 200 }, (_, seed) => play(seed, motion, width, late, unsteady)).filter(({ done }) => done).length / 200;

  it.each(PUZZLE_LEVELS)('always gives way to a steady one, and nearly always to an ordinary one, at level %i', level => {
    const width = PUZZLE_CURVE[level].catchWidth;
    for (const motion of MOTIONS) {
      expect(share(motion, width, 0.005, 0.03)).toBeGreaterThan(0.99);
      expect(share(motion, width, 0.015, 0.055)).toBeGreaterThan(0.93);
    }
  });

  it.each(PUZZLE_LEVELS)('seldom gives way to one that closes over and over without looking, at level %i', level => {
    for (const motion of MOTIONS) {
      let through = 0;
      for (let seed = 0; seed < 300; seed++) {
        const game = deal(seed, motion, PUZZLE_CURVE[level].catchWidth);
        while (!game.done && !game.over) {
          for (let t = 0; t < 0.45; t += FRAME) game.update(FRAME);
          game.grab();
        }
        through += Number(game.done);
      }
      expect(through / 300).toBeLessThan(motion === 'spin' ? 0.5 : 0.25);
    }
  });
});
