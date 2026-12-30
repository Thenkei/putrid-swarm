import { describe, expect, it } from 'vitest';
import { PUZZLE_CURVE, PUZZLE_LEVELS } from '../src/core/difficulty';
import { Haul, HAUL_FUMBLE, slackFor, SNAG_SECONDS, SNAG_WIDTH, type HaulEvent } from '../src/core/haul';
import { createRng } from '../src/core/rng';

const FRAME = 1 / 60;
/** A person reads the gauge late: every decision is taken on what it showed this long ago. */
const REACTION = 0.2;
const SEEDS = Array.from({ length: 200 }, (_, seed) => seed);

interface Run { readonly end: HaulEvent; readonly pulls: number; readonly minutes: number; readonly seconds: number }
interface Reading { strain: number; biting: boolean; slack: number; easeOff: boolean }

/** Plays a haul: `wants` says, from what the gauge showed a moment ago, whether to be pulling. */
function play(haul: Haul, wants: (seen: Reading, pulling: boolean) => boolean, reaction = REACTION): Run {
  const seen: Reading[] = [];
  let minutes = 0;
  for (let frame = 0; frame < 60 * 120; frame++) {
    seen.push({ strain: haul.strain, biting: haul.biting !== null, slack: haul.limit, easeOff: haul.pulling && haul.easeOff });
    const wanted = wants(seen[Math.max(0, seen.length - 1 - Math.round(reaction / FRAME))]!, haul.pulling);
    if (wanted && !haul.pulling) minutes += haul.grip();
    if (!wanted && haul.pulling) haul.release();
    const end = haul.update(FRAME).find(event => event !== 'through');
    if (end) return { end, pulls: haul.pulls, minutes, seconds: frame * FRAME };
  }
  throw new Error('the haul never ended');
}

/** Lets go before the mark of the next snag, holds through one, and rests right down. */
const attentive = (seen: Reading, pulling: boolean): boolean =>
  (pulling ? seen.biting || seen.strain < Math.min(seen.slack - 0.08, 0.86) : seen.strain < 0.02);

describe.each(PUZZLE_LEVELS)('the haul at level %i', level => {
  const shape = PUZZLE_CURVE[level].haul;
  const deal = (seed: number) => new Haul(createRng(seed), shape);

  it('spaces its snags apart, with one always the biggest of the day', () => {
    for (const seed of SEEDS) {
      const { snags } = deal(seed);
      expect(snags).toHaveLength(shape.snags);
      snags.forEach((snag, i) => {
        expect(snag.at).toBeGreaterThan(i ? snags[i - 1]!.at + SNAG_WIDTH : 0);
        expect(snag.at + SNAG_WIDTH).toBeLessThan(1);
        expect(snag.bite).toBeGreaterThanOrEqual(shape.bite[0]);
        expect(snag.bite).toBeLessThanOrEqual(shape.bite[1]);
      });
      expect(Math.max(...snags.map(snag => snag.bite))).toBe(shape.bite[1]);
    }
  });

  it('always comes home for an attentive hand, slow to react, at a fair price and in a fair time', () => {
    const runs = SEEDS.map(seed => play(deal(seed), attentive));
    expect(runs.every(run => run.end === 'home')).toBe(true);
    // Most hauls cost nothing beyond the search, and a cautious hand never loses more than a few minutes.
    expect(runs.filter(run => run.minutes === 0).length / runs.length).toBeGreaterThan(0.6);
    expect(Math.max(...runs.map(run => run.minutes))).toBeLessThanOrEqual(3 * HAUL_FUMBLE.minutesPerPull);
    expect(Math.max(...runs.map(run => run.seconds))).toBeLessThan(30);
  });

  it('warns in time to rest before a dangerous snag at either pulling speed', () => {
    for (const hard of [false, true]) {
      const runs = SEEDS.map(seed => {
        const haul = deal(seed);
        haul.setHeave(hard);
        return play(haul, (seen, pulling) => pulling ? !seen.easeOff : seen.strain < 0.01, 0.3);
      });
      expect(runs.filter(run => run.end !== 'home')).toEqual([]);
      expect(Math.max(...runs.map(run => run.seconds))).toBeLessThan(30);
    }
  });

  it('leaves a hand that waits for the word the time to read it', () => {
    const runs = SEEDS.map(seed => play(deal(seed), (seen, pulling) => pulling ? !seen.easeOff : seen.strain < 0.01, 0.45));
    expect(runs.filter(run => run.end !== 'home')).toEqual([]);
  });

  it('lets an impatient hand take hold again as soon as the rest cue lifts', () => {
    for (const hard of [false, true]) {
      const runs = SEEDS.map(seed => {
        const haul = deal(seed);
        haul.setHeave(hard);
        return play(haul, (seen, pulling) => pulling ? !seen.easeOff : !haul.needsRest, 0.3);
      });
      expect(runs.filter(run => run.end !== 'home')).toEqual([]);
      expect(Math.max(...runs.map(run => run.seconds))).toBeLessThan(30);
    }
  });

  it('comes home in the pulls it promises with strain to spare', () => {
    // The promise is counted for a hand that stops at 0.92. This one lets go a frame late, so it is given a little more.
    const limit = 0.95;
    for (const seed of SEEDS) {
      const haul = deal(seed);
      for (let end: HaulEvent | undefined; end !== 'home';) {
        const { next, biting, strain, position, pulling } = haul;
        const tooMuch = strain >= limit || (next !== null && position >= next.at && strain + next.bite > limit);
        if (!pulling && strain === 0) haul.grip();
        else if (pulling && !biting && tooMuch) haul.release();
        end = haul.update(1 / 120).find(event => event !== 'through');
        expect(end).not.toBe('snapped');
      }
      expect(haul.pulls).toBeLessThanOrEqual(haul.par);
      expect(haul.free).toBe(haul.par + HAUL_FUMBLE.sparePulls);
    }
  });

  it('snaps for whoever just holds on, whatever the deal', () => {
    for (const seed of SEEDS) expect(play(deal(seed), () => true).end).toBe('snapped');
  });

  it('lets a hand work at its own pace in either grip without losing the release cue', () => {
    for (const hard of [false, true]) {
      for (const seed of SEEDS) {
        const haul = deal(seed);
        haul.setHeave(hard);
        let end: HaulEvent | undefined;
        for (let i = 0; i < 100 && !end; i++) {
          if (haul.easeOff && haul.pulling) {
            haul.release();
            haul.update(2);
          }
          if (!haul.pulling) haul.grip();
          end = haul.tug().find(event => event !== 'through');
          haul.update(5);
        }
        expect(end).toBe('home');
      }
    }
  });

  it('makes a string of little tugs cost daylight', () => {
    const lost = SEEDS.slice(0, 40).map(seed =>
      play(deal(seed), ({ strain, biting }, pulling) => (pulling ? biting || strain < 0.12 : strain < 0.02)).minutes);
    expect(Math.min(...lost)).toBeGreaterThanOrEqual(HAUL_FUMBLE.minutesPerPull);
    expect(lost.reduce((sum, minutes) => sum + minutes, 0) / lost.length).toBeGreaterThan(3 * HAUL_FUMBLE.minutesPerPull);
  });
});

describe.each(['sling', 'pliers'] as const)('working the %s during a pull', tool => {
  const shape = PUZZLE_CURVE[2].haul;
  const atSnag = (index = 0) => {
    const haul = new Haul(createRng(7), shape, tool);
    haul.resume(haul.snags[index]!.at, index + 1);
    return haul;
  };

  it('braces a partway pull without giving back strain or changing what the tool saves', () => {
    const short = atSnag(), long = atSnag();
    expect(short.tug()).toEqual([]);
    expect(short.braced).toBe(false);
    for (const haul of [short, long]) haul.grip();
    short.tug();
    long.update(.15);
    const { position, strain, pulls } = short;
    expect(short.update(60)).toEqual([]);
    expect(short).toMatchObject({ braced: true, position, strain, pulls, pulling: true });
    for (const haul of [short, long]) haul.help('up');
    for (let i = 0; i < 5; i++) {
      expect(short.tug()).toEqual(long.update(.15));
      expect(short.position).toBeCloseTo(long.position, 6);
      expect(short.strain).toBeCloseTo(long.strain, 6);
      expect(short.pulls).toBe(long.pulls);
    }
    expect(short.passed).toBe(1);
    short.release();
    expect(short.braced).toBe(false);
    short.update(2);
    expect(short.strain).toBe(0);
    short.grip();
    const start = short.position;
    short.update(.1);
    expect(short.position).toBeGreaterThan(start);
  });

  it('takes one stroke in the right direction, and forgets it on release, reload or clearing the snag', () => {
    const haul = atSnag();
    const limit = haul.limit;
    expect(haul.help('up')).toBe(false);
    haul.grip();
    expect(haul.help('down')).toBe(false);
    expect(haul.limit).toBe(limit);
    expect(haul.help('up')).toBe(true);
    expect(haul.help('up')).toBe(false);
    expect(haul.limit).toBeGreaterThan(limit);
    haul.update(0.3);
    haul.release();
    expect(haul.limit).toBe(limit);
    expect(haul.position).toBe(haul.next!.at);
    const restored = new Haul(createRng(7), shape, tool);
    restored.resume(haul.position, haul.pulls);
    restored.grip();
    expect(restored.help('up')).toBe(true);
    expect(restored.update(SNAG_SECONDS + 0.02)).toEqual(['through']);
    expect(restored.helped).toBe(false);
    expect(restored.stroke(1)).toBe(tool === 'sling' ? 'up' : 'down');
    expect(restored.help(restored.stroke(1))).toBe(true);
  });

  it('rewards early handling, keeps the entry reading, and gives no strain back for a late correction', () => {
    const finish = (fraction: number) => {
      const haul = atSnag();
      haul.grip();
      haul.update(fraction * SNAG_SECONDS);
      const before = haul.strain;
      expect(haul.help('up')).toBe(true);
      expect(haul.strain).toBe(before);
      expect(haul.entryStrain).toBeCloseTo(0, 6);
      const forecast = 1 - haul.limit;
      expect(haul.update((1 - fraction) * SNAG_SECONDS + 0.01)).toEqual(['through']);
      expect(haul.strain).toBeCloseTo(forecast, 1);
      return forecast;
    };
    const start = finish(0), mid = finish(0.45);
    if (tool === 'sling') expect(mid).toBeCloseTo(start);
    else expect(mid).toBeGreaterThan(start);
    expect(finish(0.8)).toBeGreaterThan(mid);
    expect(finish(0.9)).toBeLessThan(atSnag().next!.bite);
  });

  it('loads the rear crate late and the wire evenly, preserving the deal, allowance and unassisted peak', () => {
    const haul = atSnag(), plain = new Haul(createRng(7), shape);
    expect(haul.snags).toEqual(plain.snags);
    expect(haul.free).toBe(plain.free);
    plain.resume(haul.position, haul.pulls);
    for (const hand of [plain, haul]) {
      hand.grip();
      hand.update(SNAG_SECONDS / 2);
    }
    if (tool === 'sling') expect(haul.strain).toBeLessThan(plain.strain);
    else expect(haul.strain).toBeCloseTo(plain.strain);
    expect(haul.entryStrain).toBeCloseTo(0, 6);
    for (const hand of [plain, haul]) hand.update(SNAG_SECONDS / 2 + 0.01);
    expect(haul.strain).toBeCloseTo(plain.strain, 6);
    expect(haul.position).toBe(plain.position);
  });

  it('keeps the release warning safe at either speed even when a stroke comes late or is missed', () => {
    for (const hard of [false, true]) {
      for (const seed of SEEDS) {
        const haul = new Haul(createRng(seed), shape, tool);
        haul.setHeave(hard);
        const game = play(haul, (seen, pulling) => {
          if (pulling && haul.biting && !haul.helped && haul.passed % 2 === seed % 2 &&
            haul.position - haul.biting.at >= SNAG_WIDTH * (seed % 10) / 10) haul.help(haul.stroke(haul.passed));
          return pulling ? !seen.easeOff : seen.strain < 0.01;
        }, 0.3);
        expect(game.end).toBe('home');
      }
    }
  });
});

describe('holding and letting go', () => {
  const shape = PUZZLE_CURVE[0].haul;
  const upTo = (haul: Haul, stop: () => boolean): void => {
    for (let i = 0; i < 6000 && !stop(); i++) haul.update(FRAME);
  };

  it('forecasts the entry reading for either grip, holding the mark until the snag clears', () => {
    for (const hard of [false, true]) {
      const haul = new Haul(createRng(7), { snags: 1, bite: [0.5, 0.5] });
      haul.resume(haul.next!.at - 0.1, 1);
      const ordinary = haul.entryStrain!;
      haul.setHeave(hard);
      const projected = haul.entryStrain!;
      if (hard) expect(projected).toBeLessThan(ordinary);
      haul.grip();
      upTo(haul, () => !!haul.biting);
      expect(haul.strain).toBeCloseTo(projected, 1);
      const entry = haul.entryStrain;
      haul.update(0.3);
      expect(haul.entryStrain).toBeCloseTo(entry!);
      haul.release();
      expect(haul.entryStrain).toBe(haul.strain);
      haul.update(2);
      expect(haul.entryStrain).toBe(0);
      haul.grip();
      upTo(haul, () => haul.passed === 1);
      expect(haul.entryStrain).toBeNull();
    }
  });

  it('trades speed on clear line for a harder bite and locks the grip selector during a pull', () => {
    const smooth = new Haul(createRng(3), shape), hard = new Haul(createRng(3), shape);
    hard.setHeave(true);
    expect(smooth.limit).toBe(slackFor(smooth.next!));
    expect(hard.limit).toBeLessThan(smooth.limit);
    expect(hard.free).toBe(smooth.free);
    for (const haul of [smooth, hard]) {
      haul.grip();
      haul.update(0.3);
    }
    expect(hard.position).toBeGreaterThan(smooth.position);
    hard.setHeave(false);
    expect(hard.heaving).toBe(true);
    hard.release();
    hard.setHeave(false);
    expect(hard.limit).toBe(smooth.limit);
  });

  it('only lets a strong hand ease once on clear line without losing strain or paying twice', () => {
    const haul = new Haul(createRng(7), shape);
    haul.setHeave(true);
    expect(haul.soften()).toBe(false);
    haul.grip();
    haul.update(.25);
    const before = haul.strain, at = haul.position, limit = haul.limit;
    expect(haul.soften()).toBe(true);
    expect(haul.heaving).toBe(false);
    expect(haul.limit).toBeGreaterThan(limit);
    expect(haul.strain).toBe(before);
    expect(haul.position).toBe(at);
    expect(haul.pulls).toBe(1);
    expect(haul.soften()).toBe(false);
    haul.release();
    haul.resume(haul.next!.at, 1);
    haul.setHeave(true);
    haul.grip();
    haul.update(.15);
    expect(haul.soften()).toBe(false);
    expect(haul.heaving).toBe(true);
    for (const tool of ['sling', 'pliers'] as const) {
      const other = new Haul(createRng(7), shape, tool);
      other.setHeave(true);
      other.grip();
      expect(other.soften()).toBe(false);
    }
  });

  it('keeps a safe snag marked safe until it clears, even past the entry mark', () => {
    const haul = new Haul(createRng(4), PUZZLE_CURVE[2].haul);
    haul.setHeave(true);
    haul.resume(haul.next!.at, 1);
    haul.grip();
    upTo(haul, () => haul.strain > haul.limit);
    expect(haul.biting).not.toBeNull();
    expect(haul.easeOff).toBe(false);
    upTo(haul, () => haul.passed === 1);
    expect(haul.passed).toBe(1);
  });

  it('never says to hold on through a snag that leaves no time to let go behind it', () => {
    const haul = new Haul(createRng(7), { snags: 1, bite: [0.7, 0.7] });
    haul.resume(haul.next!.at - 0.12, 1);
    haul.grip();
    upTo(haul, () => haul.biting !== null);
    const said: boolean[] = [];
    upTo(haul, () => { if (haul.biting) said.push(haul.easeOff); return haul.passed === 1; });
    // It does come through, and the line has not a second left in it.
    expect(haul.passed).toBe(1);
    expect(haul.strain).toBeGreaterThan(0.85);
    expect(said.length).toBeGreaterThan(20);
    expect(said).not.toContain(false);
    expect(haul.easeOff).toBe(true);
  });

  it('lets the line settle after a heave before loading up the next snag', () => {
    const haul = new Haul(createRng(153), PUZZLE_CURVE[2].haul);
    haul.setHeave(true);
    haul.resume(haul.next!.at, 1);
    haul.grip();
    upTo(haul, () => haul.passed === 1);
    const { position, strain } = haul;
    haul.update(0.06);
    expect([haul.position, haul.strain]).toEqual([position, strain]);
    haul.update(0.1);
    expect(haul.position).toBeGreaterThan(position);
  });

  it('warns before pulling a dangerous snag, and releases to the same rest point', () => {
    const haul = new Haul(createRng(5), { snags: 1, bite: [0.76, 0.76] });
    haul.setHeave(true);
    haul.grip();
    upTo(haul, () => haul.easeOff);
    expect(haul.biting).toBeNull();
    upTo(haul, () => haul.biting !== null);
    expect(haul.easeOff).toBe(true);
    haul.release();
    expect(haul.position).toBe(haul.next!.at);
    expect(haul.canRest(haul.position)).toBe(true);
    expect(haul.needsRest).toBe(true);
    haul.update(2);
    expect(haul.needsRest).toBe(false);
    expect(haul.tightEntry).toBe(false);
  });

  it('can catch the line at a warning, but deliberate further tugs can still snap it', () => {
    const haul = new Haul(createRng(5), { snags: 1, bite: [0.76, 0.76] });
    haul.grip();
    upTo(haul, () => haul.easeOff);
    const { position, strain } = haul;
    haul.tug();
    haul.update(30);
    expect(haul).toMatchObject({ position, strain, braced: true, easeOff: true });
    const events = Array.from({ length: 60 }, () => haul.tug()).flat();
    expect(events.at(-1)).toBe('snapped');
    expect(haul).toMatchObject({ pulling: false, braced: false });
  });

  it('slips a snag back when let go of halfway, and keeps one that came through', () => {
    const haul = new Haul(createRng(3), shape);
    const [first] = haul.snags;
    haul.grip();
    upTo(haul, () => haul.biting !== null);
    haul.release();
    expect(haul.position).toBe(first!.at);
    expect(haul.passed).toBe(0);
    upTo(haul, () => haul.strain === 0);
    haul.grip();
    upTo(haul, () => haul.passed === 1);
    haul.release();
    expect(haul.position).toBeGreaterThanOrEqual(first!.at + SNAG_WIDTH);
    expect(haul.passed).toBe(1);
  });

  it('plays the same at any frame rate', () => {
    const at = (frame: number) => {
      const haul = new Haul(createRng(5), shape);
      haul.grip();
      let events: HaulEvent[] = [];
      for (let time = 0; time < 1.2 - 1e-9; time += frame) events = events.concat(haul.update(frame));
      return { position: haul.position, strain: haul.strain, events };
    };
    const smooth = at(1 / 120);
    for (const frame of [1 / 60, 1 / 30, 0.1]) {
      expect(at(frame).events).toEqual(smooth.events);
      expect(at(frame).position).toBeCloseTo(smooth.position, 6);
      expect(at(frame).strain).toBeCloseTo(smooth.strain, 6);
    }
  });

  it('counts a pull once, and nothing after the end', () => {
    const haul = new Haul(createRng(9), shape);
    haul.grip();
    haul.grip();
    expect(haul.pulls).toBe(1);
    upTo(haul, () => haul.strain === 1);
    // The hand is still on the line when it goes: letting go of it, or taking it again, is no longer a move.
    expect(haul.pulling).toBe(false);
    expect(haul.grip()).toBe(0);
    expect(haul.pulls).toBe(1);
    expect(haul.update(5)).toEqual([]);
  });

  it('is picked up exactly where it was let go of, and nowhere it could not lie', () => {
    const haul = new Haul(createRng(4), shape);
    haul.grip();
    upTo(haul, () => haul.passed === 1);
    haul.release();
    const again = new Haul(createRng(4), shape);
    again.resume(haul.position, haul.pulls);
    expect(again).toMatchObject({ position: haul.position, passed: 1, pulls: 1, strain: 0, pulling: false });
    const { at } = haul.snags[1]!;
    expect([0, at, at + SNAG_WIDTH, haul.position].map(position => haul.canRest(position))).toEqual([true, true, true, true]);
    expect([-0.01, 1, at + SNAG_WIDTH / 2, NaN, Infinity].map(position => haul.canRest(position))).toEqual([false, false, false, false, false]);
  });
});
