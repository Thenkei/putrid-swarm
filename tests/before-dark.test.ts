import { describe, expect, it } from 'vitest';
import { BeforeDark, TARGET } from '../src/dev/before-dark';

describe('the practice visit before dark', () => {
  it('lets a partial haul and two full finds beat the target with ten minutes lost', () => {
    const visit = new BeforeDark('garage', 0);
    expect(visit.left).toBe(3);
    visit.start('a');
    visit.collect(false);
    visit.spend(10);
    expect(visit.left).toBe(2);
    visit.start('b');
    visit.collect(true);
    visit.start('c');
    expect(visit.spend(8)).toBe(0);
    expect(visit.left).toBe(0);
    visit.collect(true);
    expect(visit.score).toBeGreaterThan(TARGET);
  });

  it('takes the tighter of the clock and the street allowance', () => {
    const visit = new BeforeDark('grocery', 42);
    visit.start('records');
    visit.noise += 2;
    expect(visit.left).toBe(2);
    visit.noise++;
    expect(visit.left).toBe(1);
    expect(visit.minutes).toBe(70);
    visit.spend(11);
    expect(visit.left).toBe(1);
    visit.start('records');
    expect(visit.left).toBe(0);
    expect(visit.spend(40)).toBe(29);
    expect(visit.minutes).toBe(0);
  });
});
