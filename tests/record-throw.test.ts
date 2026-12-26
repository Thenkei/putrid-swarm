import { describe, expect, it } from 'vitest';
import { PUZZLE_CURVE, PUZZLE_LEVELS } from '../src/core/difficulty';
import { basketOpening, recordAisle, recordThrow, RELEASE, TILES } from '../src/core/record-throw';
import { createRng } from '../src/core/rng';

describe('the three pressings', () => {
  const aisle = recordAisle(createRng(7), 62);

  it('gives the small single a sharper response near full power while the heavy LP is steady', () => {
    const gain = (album: number, power: number) => {
      const x = (power: number) => recordThrow(aisle, album, { power, loft: 85 }).at(.1).x;
      return x(power + 1) - x(power);
    };
    expect(gain(0, 80)).toBeCloseTo(gain(0, 20));
    expect(gain(1, 80)).toBeGreaterThan(gain(1, 20));
    expect(gain(1, 0)).toBeGreaterThan(gain(0, 0));
    expect(gain(1, 80)).toBeGreaterThan(gain(0, 80));
    expect(basketOpening(aisle.cart, 1).left).toBeLessThan(basketOpening(aisle.cart, 0).left);
  });

  it('shows the same roll and dip on every throw of the warped disc', () => {
    const throwLP = (album: number) => recordThrow(aisle, album, { power: 64, loft: 85 });
    const warped = throwLP(2);
    expect(warped.at(0)).toEqual(RELEASE);
    expect(throwLP(0).roll(.2)).toBe(0);
    expect(throwLP(1).roll(.2)).toBe(0);
    expect(warped.roll(.2)).toBeGreaterThan(0);
    expect(warped.roll(.5)).toBeLessThan(0);
    expect(warped.at(.35)).toEqual(throwLP(2).at(.35));
    const drop = (t: number) => warped.at(t).y;
    const bend = (t: number) => drop(t - .1) + drop(t + .1) - 2 * drop(t);
    expect(bend(.35)).toBeLessThan(bend(.65));
  });

  it.each(PUZZLE_LEVELS)('leaves five quiet power ticks at every possible basket position on level %i', level => {
    const rim = PUZZLE_CURVE[level].basketWidth;
    for (let x = 265; x <= 381 - rim; x++) {
      const cart = { x, width: rim, height: rim * 1.1 };
      // Fill the entire possible footprint with the tallest flour stack.
      // A throw that clears this wall clears every legal arrangement.
      const sacks = { x: 108, width: x - 18 - 108, height: 76 + 88 - rim };
      for (let album = 0; album < 3; album++) {
        let run = 0;
        for (let power = 0; power <= 100 && run < 5; power++) {
          const shot = recordThrow({ cart, sacks }, album, { power, loft: 85 });
          run = shot.hit === 'baskets' && !shot.rim ? run + 1 : 0;
        }
        expect(run, `album ${album}, basket at ${x}`).toBe(5);
      }
    }
  });

  it.each(PUZZLE_LEVELS)('keeps the warped flight above the first obstacle until the drawn impact at level %i', level => {
    const contacts = new Set<string>();
    for (let seed = 0; seed < 10; seed++) {
      const aisle = recordAisle(createRng(seed), PUZZLE_CURVE[level].basketWidth);
      for (let power = 0; power <= 100; power += 5) {
        for (const loft of [0, 33, 55, 85, 100]) {
          const { hit, at, time } = recordThrow(aisle, 2, { power, loft });
          contacts.add(hit);
          const { x, y } = at(time);
          if (hit === 'floor') expect(y).toBeCloseTo(TILES, 3);
          if (hit !== 'flour' && hit !== 'baskets') continue;
          const stack = hit === 'flour' ? aisle.sacks : aisle.cart;
          const top = TILES - stack.height;
          if (x > stack.x + .001) expect(y).toBeCloseTo(top, 3);
          else expect(y).toBeGreaterThanOrEqual(top);
          const before = at(time - .001);
          expect(before.x < stack.x || before.y < top).toBe(true);
        }
      }
    }
    expect([...contacts]).toEqual(expect.arrayContaining(['baskets', 'flour', 'floor', 'window']));
  });
});
