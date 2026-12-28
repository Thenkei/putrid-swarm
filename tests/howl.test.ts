import { describe, expect, it } from 'vitest';
import { PUZZLE_CURVE, PUZZLE_LEVELS } from '../src/core/difficulty';
import { Howl, HOWL, HOWL_FUMBLE, ROOM, type HowlEvent, type HowlShape, type Spot } from '../src/core/howl';
import { createRng } from '../src/core/rng';
import { scavengeEn } from '../src/i18n/scavenge-en';
import { scavengeFr } from '../src/i18n/scavenge-fr';

const FRAME = 1 / 60;
const SEEDS = Array.from({ length: 150 }, (_, seed) => seed);

/** Says every frame where the mic should go next, from how loud it is and nothing else. */
type Hand = (level: number, mic: Spot) => Spot;
interface Run { readonly end: 'silence' | 'found' | 'never'; readonly heads: number; readonly minutes: number }

function play(shape: HowlShape, seed: number, hand: Hand): Run {
  const howl = new Howl(createRng(seed), shape);
  let minutes = 0;
  for (let frame = 0; frame < 60 * 60; frame++) {
    howl.carry(hand(howl.level, howl.mic));
    for (const event of howl.update(FRAME)) {
      if (event === 'turned') minutes += howl.toll;
      if (event === 'silence' || event === 'found') return { end: event, heads: howl.heads, minutes };
    }
  }
  return { end: 'never', heads: howl.heads, minutes };
}

const towards = ({ x, y }: Spot, angle: number, far: number): Spot => ({ x: x + Math.cos(angle) * far, y: y + Math.sin(angle) * far });
const inside = ({ x, y }: Spot): boolean => x >= 0 && x <= ROOM.width && y >= 0 && y <= ROOM.height;

/** Goes on while the howl falls and turns off when it swells, judging `every` so many seconds; strikes out again where it only drops. */
function listening(seed: number, every: number, speed: number): Hand {
  const rng = createRng(seed + 5);
  let way = rng.next() * 0.8 - 0.4, before = 1, wait = every, turns = 0, stuck = 0;
  return (level, mic) => {
    if (level === 0) {
      [before, wait, turns] = [0, every, 0];
      return mic;
    }
    wait -= FRAME;
    if (wait <= 0) {
      wait = every;
      const falling = level < before - 0.012;
      before = level;
      if (falling) turns = 0;
      else {
        way += (++turns % 2 ? 1 : -1) * (Math.PI / 2 + rng.next() * 0.7) * (turns % 4 ? 1 : 1.5);
        if (level < HOWL.dip * 1.25 && ++stuck > 3) {
          stuck = 0;
          way = Math.atan2(rng.next() * ROOM.height - mic.y, (mic.x > ROOM.width / 2 ? 20 : ROOM.width - 20) - mic.x);
          wait = 0.55;
        }
      }
    }
    // Not into a wall.
    if (!inside(towards(mic, way, 8))) way = Math.atan2(ROOM.height / 2 - mic.y, ROOM.width / 2 - mic.x) + rng.next() - 0.5;
    return towards(mic, way, speed * Math.min(1, 0.35 + level * 1.4) * FRAME);
  };
}

/** Waves about at random; `stops` when it happens on the quiet, or does not even notice. */
function waving(seed: number, stops: boolean): Hand {
  const rng = createRng(seed + 9);
  let to: Spot = ROOM.start;
  return (level, mic) => {
    if (stops && level === 0) return to = mic;
    if (Math.hypot(to.x - mic.x, to.y - mic.y) < 4) to = { x: rng.next() * ROOM.width, y: rng.next() * ROOM.height };
    return towards(mic, Math.atan2(to.y - mic.y, to.x - mic.x), 180 * FRAME);
  };
}

/** Every place of the room, on a grid finer than the smallest quiet place. */
const EVERYWHERE: readonly Spot[] = Array.from({ length: (ROOM.width / 5 + 1) * (ROOM.height / 6 + 1) }, (_, i) =>
  ({ x: i % (ROOM.width / 5 + 1) * 5, y: Math.floor(i / (ROOM.width / 5 + 1)) * 6 }));
function levels(howl: Howl): readonly { readonly at: Spot; readonly level: number }[] {
  const mic = howl.mic;
  const heard = EVERYWHERE.map(at => {
    howl.mic = at;
    return { at, level: howl.level };
  });
  howl.mic = mic;
  return heard;
}

describe.each(PUZZLE_LEVELS)('the howl at level %i', level => {
  const shape = PUZZLE_CURVE[level].howl;
  const share = (hand: (seed: number) => Hand, won: (run: Run) => boolean): number =>
    SEEDS.filter(seed => won(play(shape, seed, hand(seed)))).length / SEEDS.length;
  const out = ({ end }: Run): boolean => end === 'silence';
  const free = (run: Run): boolean => out(run) && run.minutes === 0;

  it('lets out whoever follows it down, and mostly for nothing', () => {
    expect(share(seed => listening(seed, 0.28, 150), out)).toBeGreaterThan(0.92);
    expect(share(seed => listening(seed, 0.28, 150), free)).toBeGreaterThan(0.7);
  });

  it('gives nothing to a mic that never moves, nor to one that never stops', () => {
    expect(share(() => (_, mic) => mic, out)).toBe(0);
    expect(share(seed => waving(seed, false), out)).toBe(0);
  });

  it('pays listening better than luck, once the town hall is open', () => {
    const lucky = share(seed => waving(seed, true), free);
    if (level) expect(lucky).toBeLessThan(share(seed => listening(seed, 0.28, 150), free) - 0.25);
  });

  it('starts each note loud, with somewhere quiet and nowhere else as quiet', () => {
    for (const seed of SEEDS.slice(0, 40)) {
      for (let dead = 0; dead < shape.notes; dead++) {
        const howl = new Howl(createRng(seed), shape);
        expect(howl.resume(dead, 0)).toBe(true);
        const heard = levels(howl);
        const quiet = heard.filter(({ level: loud }) => loud === 0);
        expect(quiet.length).toBeGreaterThan(0);
        // One place only: all of it lies within its own width.
        for (const { at } of quiet) expect(Math.hypot(at.x - quiet[0]!.at.x, at.y - quiet[0]!.at.y)).toBeLessThanOrEqual(shape.quiet * 2);
        const dips = heard.filter(({ level: loud }) => loud === HOWL.dip);
        expect(dips.length > 0, `note ${dead}`).toBe(dead >= shape.notes - shape.dips);
        if (!dead) {
          expect(howl.level).toBeGreaterThan(0.55);
          expect(howl.dipped).toBe(false);
        }
      }
    }
  });

  it('does not depend on the frame rate', () => {
    const run = (frame: number): { readonly events: readonly HowlEvent[]; readonly mic: Spot } => {
      const howl = new Howl(createRng(3), shape);
      const events: HowlEvent[] = [];
      for (let t = 0; t < 12 - 1e-9; t += frame) {
        // Each second, somewhere else.
        howl.carry({ x: (Math.floor(t + 1e-9) * 83) % ROOM.width, y: (Math.floor(t + 1e-9) * 29) % ROOM.height });
        events.push(...howl.update(frame));
      }
      return { events, mic: howl.mic };
    };
    const [coarse, fine] = [run(1 / 20), run(1 / 120)];
    expect(coarse.events).toEqual(fine.events);
    expect(coarse.mic.x).toBeCloseTo(fine.mic.x, 6);
  });
});

describe('the street', () => {
  const shape = PUZZLE_CURVE[1].howl;

  it('only reveals a drifting pocket while listening after finding silence on the current note', () => {
    const howl = new Howl(createRng(7), shape);
    howl.cupped = true;
    expect(howl.pocket).toBeNull();
    const silence = levels(howl).find(p => !p.level)!.at;
    howl.mic = silence;
    howl.carry(silence);
    howl.update(.02);
    const first = howl.pocket!;
    expect(first).not.toBeNull();
    howl.carry(first);
    howl.update(.25);
    expect(howl.pocket).not.toEqual(first);
    howl.cupped = false;
    expect(howl.pocket).toBeNull();
    howl.cupped = true;
    howl.update(HOWL.dying);
    expect(howl.dead).toBe(1);
    expect(howl.pocket).toBeNull();
  });

  it('lets a hand over the grille trade reach for a quieter crossing without silencing a note', () => {
    const loud = new Howl(createRng(4), { ...shape, drift: 0 });
    const muffled = new Howl(createRng(4), { ...shape, drift: 0 });
    muffled.cupped = true;
    expect(muffled.heard).toBeCloseTo(loud.level * HOWL.cuppedVolume);
    for (const mic of [loud, muffled]) {
      mic.update(1);
      expect(mic.dead).toBe(0);
    }
    expect(muffled.attention).toBeCloseTo(loud.attention * HOWL.cuppedVolume);
    const to = { x: ROOM.width, y: ROOM.start.y };
    for (const mic of [loud, muffled]) {
      mic.carry(to);
      mic.update(0.2);
    }
    expect(muffled.mic.x).toBeCloseTo(HOWL.cuppedHand * 0.2);
    expect(muffled.mic.x).toBeLessThan(loud.mic.x);
    muffled.cupped = false;
    expect(muffled.heard).toBe(muffled.level);
  });

  it('brakes a long sweep in silence but lets a flick or a fine adjustment finish', () => {
    const howl = new Howl(createRng(1), { ...shape, drift: 0 });
    const [edge, inside] = levels(howl).filter(({ level }) => level === 0);
    howl.cupped = true;
    howl.carry(edge!.at);
    howl.update(.05);
    howl.uncover(true);
    expect(howl.destination).toEqual(edge!.at);
    howl.update(.6);
    expect(howl.level).toBe(0);
    howl.cupped = true;
    howl.carry(inside!.at);
    howl.uncover(true);
    expect(howl.destination).toEqual(inside!.at);
    howl.update(.04);
    const stopped = howl.mic;
    howl.cupped = true;
    howl.carry(ROOM.start);
    howl.releaseSweep(true);
    expect(howl.cupped).toBe(true);
    expect(howl.destination).toEqual(stopped);
    howl.carry(ROOM.start);
    expect(howl.uncover(true)).toBe(false);
    expect(howl.destination).toEqual(stopped);
    expect(howl.update(.25)).not.toContain('back');
    expect(howl.mic).toEqual(stopped);
    expect(howl.canEcho).toBe(true);
  });

  it('only throws an echo on a deliberate release while it is at the grille', () => {
    const { returnIn, window, fade } = HOWL.echo;
    const howl = new Howl(createRng(4), { ...shape, drift: 0 });
    const cup = (seconds: number) => {
      howl.cupped = true;
      howl.update(seconds);
    };
    cup(returnIn - .1);
    expect(howl.uncover(true)).toBe(false);
    cup(returnIn + .1);
    expect(howl.echo).toBe(1);
    expect(howl.uncover(false)).toBe(false);
    expect(howl.distraction).toBe(0);
    cup(returnIn + window + .1);
    expect(howl.echo).toBeNull();
    cup(fade + returnIn);
    expect(howl.uncover(true)).toBe(true);
    const attention = howl.attention;
    howl.update(.3);
    expect(howl.attention).toBeLessThan(attention);
    expect(howl.heard).toBeGreaterThan(0);
    expect(howl.dying).toBe(0);
    cup(returnIn + .1);
    expect(howl.uncover(true)).toBe(false);
    expect(howl.distraction).toBe(0);
    const silence = levels(howl).find(({ level }) => level === 0)!.at;
    howl.mic = silence;
    howl.carry(silence);
    howl.update(HOWL.dying + .02);
    expect(howl.dead).toBe(1);
    expect(howl.canEcho).toBe(true);
  });

  it('lets a false echo buy a longer crossing without undoing any head or silencing the mic', () => {
    const howl = new Howl(createRng(8), { ...shape, drift: 0 });
    howl.resume(1, HOWL.heads - 1);
    const dip = levels(howl).find(p => p.level === HOWL.dip)!.at;
    howl.mic = dip;
    howl.carry(dip);
    howl.update(2.5);
    howl.cupped = true;
    howl.update(HOWL.echo.returnIn + .1);
    expect(howl.uncover(true)).toBe(true);
    howl.carry(ROOM.start);
    howl.update(HOWL.echo.distract + .05);
    expect(howl.distraction).toBeGreaterThan(0);
    expect(howl.attention).toBeLessThan(.2);
    expect([howl.heads, howl.dead, howl.dying]).toEqual([HOWL.heads - 1, 1, 0]);
    howl.update(HOWL.echo.falseLead - HOWL.echo.distract);
    expect(howl.distraction).toBe(0);
  });

  it('points to a locally weaker echo, never through a false dip or out of a quiet spot', () => {
    const howl = new Howl(createRng(7), shape);
    howl.resume(shape.notes - 1, 0);
    let directions = 0;
    for (const { at, level } of levels(howl)) {
      howl.mic = at;
      const cue = howl.quieter;
      if (level === 0) expect(cue).toBeNull();
      if (!cue) continue;
      directions++;
      howl.mic = {
        x: Math.max(0, Math.min(ROOM.width, at.x + cue.x * HOWL.handspan)),
        y: Math.max(0, Math.min(ROOM.height, at.y + cue.y * HOWL.handspan)),
      };
      expect(howl.level).toBeLessThan(level);
    }
    expect(directions).toBeGreaterThan(0);
  });

  it('forgives two heads, charges for the next two and comes in on the fifth', () => {
    const howl = new Howl(createRng(1), shape);
    const tolls: number[] = [];
    let last: HowlEvent | undefined;
    for (let frame = 0; frame < 60 * 60 && last !== 'found'; frame++) {
      for (const event of howl.update(FRAME)) {
        if (event === 'turned') tolls.push(howl.toll);
        last = event;
      }
    }
    expect(tolls).toEqual([0, 0, HOWL_FUMBLE.minutesPerHead, HOWL_FUMBLE.minutesPerHead]);
    expect([last, howl.heads]).toEqual(['found', HOWL.heads]);
    expect(howl.update(5)).toEqual([]);
  });

  it('hears nothing where it is quiet, and a note half dead comes back faster than it was dying', () => {
    const howl = new Howl(createRng(4), { ...shape, drift: 0 });
    howl.mic = levels(howl).find(({ level }) => level === 0)!.at;
    howl.carry(howl.mic);
    expect(howl.update(HOWL.dying / 2)).toEqual(['hush']);
    expect(howl.dying).toBeCloseTo(0.5, 1);
    howl.mic = ROOM.start;
    howl.carry(howl.mic);
    expect(howl.update(HOWL.dying / 4 + 0.02)).toEqual(['back']);
    expect([howl.dying, howl.dead, howl.heads]).toEqual([0, 0, 0]);
  });

  it('is picked up again on the note it was left on, and never once it is over', () => {
    const resumed = (dead: number, heads: number): boolean => new Howl(createRng(2), shape).resume(dead, heads);
    expect(resumed(shape.notes - 1, HOWL.heads - 1)).toBe(true);
    expect(resumed(shape.notes, 0)).toBe(false);
    expect(resumed(0, HOWL.heads)).toBe(false);
    const howl = new Howl(createRng(2), shape);
    howl.resume(1, 3);
    expect([howl.dead, howl.heads, howl.dying, howl.mic]).toEqual([1, 3, 0, ROOM.start]);
  });

  it('is heard at the town hall, in both languages', () => {
    expect(scavengeFr.spots.townhall.pa.kind).toBe('howl');
    expect(scavengeEn.spots.townhall.pa.kind).toBe('howl');
  });
});
