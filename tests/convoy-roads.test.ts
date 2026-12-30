import { describe, expect, it } from 'vitest';
import { convoyLeg, dayProgress, departureMinute, isDrive, moves, route, type ConvoyRoad, type Move } from '../src/core/escape';
import { DAY_HOURS } from '../src/core/data/locations';
import { newGame } from '../src/core/game';
import { CONVOY_SECONDS, journey } from '../src/core/journey';
import { deserialize, serialize } from '../src/core/save';
import type { GameState } from '../src/core/types';
import { roadsideTrees, verge } from '../src/render/country-road';
import { countryArt, countryOf, HOME } from '../src/render/road-country';
import { WALL_HEIGHT } from '../src/render/road-dressing';
import { ROAD_PX_PER_METRE } from '../src/render/wagon-wake';
import sweep from '../src/render/wagon-turn.json';

const after = (escape: readonly Move[], flags: GameState['flags'] = { 'road:mail': 1, 'epic.moonPact': 1 }): GameState =>
  ({ ...newGame(3), day: 7, hoursLeft: 11, phase: 'escape', flags, escape });
const fork = ['goodbye', 'load', 'leonie', 'cutters'] as const;
/** One log for each of the roads of the day. */
const ROADS: Readonly<Record<ConvoyRoad, readonly Move[]>> = {
  valley: fork,
  ruts: [...fork, 'tracks'], main: [...fork, 'arrow'], round: [...fork, 'postal'],
  pines: [...fork, 'tracks', 'rescue'], siding: ['goodbye', 'load', 'marcel', 'cutters', 'tracks', 'siding'],
  orchards: [...fork, 'tracks', 'rescue', 'fill'], river: [...fork, 'tracks', 'rescue', 'fill', 'vouch'],
};
const names = Object.keys(ROADS) as ConvoyRoad[];

describe('the stretches of the last day', () => {
  it('drives every one of them on a road of its own, further and later than the one before', () => {
    const day = [ROADS.valley, ROADS.ruts, ROADS.pines, ROADS.orchards, ROADS.river].map(log => convoyLeg(after(log))!);
    expect(day.map(leg => leg.road)).toEqual(['valley', 'ruts', 'pines', 'orchards', 'river']);
    expect(day.map(leg => leg.number)).toEqual([1, 2, 3, 4, 5]);
    for (let i = 1; i < day.length; i++) expect(day[i]!.minutes).toBeGreaterThan(day[i - 1]!.minutes);
  });

  it('does not count what was looked at on the way', () => {
    const plain = convoyLeg(after(ROADS.river))!;
    const curious = convoyLeg(after([...fork, 'inspect', 'tracks', 'rescue', 'receipt', 'fill', 'ledger', 'vouch']))!;
    expect(curious).toMatchObject({ road: plain.road, number: plain.number });
    expect(curious.minutes).toBe(plain.minutes + 3 + 2 + 3);
  });

  it('finds the same stretch again after a reload, and after another go at it', () => {
    for (const log of Object.values(ROADS)) {
      const leg = convoyLeg(after(log));
      expect(convoyLeg(deserialize(serialize(after(log)))!)).toEqual(leg);
      const rewound = after(log.slice(0, -1));
      expect(convoyLeg({ ...rewound, escape: [...rewound.escape!, log.at(-1)!] })).toEqual(leg);
    }
  });

  it('is on no stretch before leaving, at a stop where something was looked at, or on any other day', () => {
    expect(convoyLeg(after(['goodbye', 'load']))).toBeUndefined();
    expect(convoyLeg(after([...fork, 'inspect']))).toBeUndefined();
    expect(convoyLeg({ ...after(fork), phase: 'day' })).toBeUndefined();
    expect(convoyLeg(newGame(3))).toBeUndefined();
    // A log that no longer holds together drives nowhere.
    expect(convoyLeg(after(['tracks']))).toBeUndefined();
  });

  it('drives after every decision that ends a stop by the road, and after no other', () => {
    const seen = new Set<Move>();
    const visit = (log: readonly Move[]): void => {
      const state = after(log), here = route(11, log, state)!;
      for (const move of moves(here)) {
        const next = route(11, [...log, move], state)!;
        // The river is crossed in its own film, and the last stops are left on foot or for good.
        const drives = next.stop !== here.stop && ['fork', 'forest', 'station', 'barrier', 'bridge'].includes(next.stop);
        expect(isDrive(move), `${log.join(' ')} ${move}`).toBe(drives);
        const key = `${here.stop} ${move}` as Move;
        if (seen.has(key)) continue;
        seen.add(key);
        visit([...log, move]);
      }
    };
    visit([]);
    expect(seen.size).toBeGreaterThan(20);
  });

  it('tells the hour of the day from the clock of the convoy', () => {
    for (const hours of [DAY_HOURS, 11, 9, 0]) expect(dayProgress(departureMinute(hours))).toBeCloseTo(1 - hours / DAY_HOURS);
  });

  it('stays longer on the longer roads', () => {
    const seconds = (road: ConvoyRoad) => journey(after(ROADS[road]), false).seconds;
    // The way out of the valley keeps its own length: the radio and the house in the mirror fill it.
    expect(seconds('valley')).toBe(6.5);
    for (const road of names) if (road !== 'valley') expect(seconds(road)).toBe(CONVOY_SECONDS[road]);
    expect(seconds('siding')).toBeLessThan(seconds('ruts'));
    expect(seconds('ruts')).toBeLessThan(seconds('main'));
    expect(journey({ ...newGame(3), day: 3 }, false).seconds).toBe(3.6);
  });
});

describe('the country they cross', () => {
  const countries = names.map(road => countryOf(after(ROADS[road])));

  it('is another one on every road, and home on every other day', () => {
    expect(new Set(countries).size).toBe(names.length);
    expect(new Set(countries.map(country => country.heading)).size).toBe(names.length);
    expect(countryOf(newGame(3))).toBe(HOME);
    expect(countryOf(null)).toBe(HOME);
  });

  it('is laid along a heading the wagon was painted in', () => {
    for (const { heading } of [HOME, ...countries]) expect(sweep.angles).toContain(heading);
  });

  it('shares its verges out between its plants, and names everything it is painted with', () => {
    for (const country of [HOME, ...countries]) {
      expect(country.plants.reduce((sum, { share }) => sum + share, 0)).toBeCloseTo(1);
      const art = countryArt(country);
      for (const { key } of [...country.plants, ...(country.landmarks ?? [])]) expect(art).toContain(key);
      if (country.ground.walls) expect(art).toContain('yard_masonry_limestone');
    }
  });

  /** Both sides of a road with `remaining` metres of it left, each in the order it is painted in. */
  const sides = (country: typeof HOME, seed: number, remaining: number) => [-1, 1].map(sign => {
    const offset = 500 + remaining * ROAD_PX_PER_METRE;
    return verge(country, roadsideTrees(offset, seed, 648, 412, 0, country), offset, sign, seed, 648, 412, 0, 0, remaining);
  });

  it('paints nothing that grows behind a trunk over it, and never changes its mind on the way', () => {
    for (const country of [HOME, ...countries]) for (const seed of [3, 54, 211]) {
      const here = sides(country, seed, 3), further = sides(country, seed, 1);
      here.forEach((stands, side) => {
        expect(stands.length).toBeGreaterThan(8);
        expect(stands.map(({ y }) => y)).toEqual(stands.map(({ y }) => y).sort((a, b) => a - b));
        const known = (list: typeof stands) => list.map(({ key, h }) => `${key} ${h}`);
        const both = new Set(known(further[side]!));
        const order = known(stands).filter(stand => both.has(stand));
        expect(known(further[side]!).filter(stand => order.includes(stand))).toEqual(order);
      });
    }
  });

  it('leaves the face of its walls clear', () => {
    for (const country of countries) for (const foot of country.ground.walls ?? []) {
      // On a straight road that runs level, how far a plant is from its middle is read off the picture.
      const level = { ...country, bends: [0, 0] as const, landmarks: [], heading: 90 };
      const across = sides(level, 54, 3).flat().map(({ y }) => (y - 412) * Math.SQRT2);
      expect(across.some(at => at > foot - WALL_HEIGHT + 1 && at < foot - 1)).toBe(false);
      expect(across.length).toBeGreaterThan(20);
    }
  });

  it('shows the river only on the way down to it', () => {
    expect(names.filter((_, i) => countries[i]!.ground.river)).toEqual(['river']);
  });
});
