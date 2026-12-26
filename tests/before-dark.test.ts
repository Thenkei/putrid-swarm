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

  it('only spends the clock on a new lost try that can still fit', () => {
    const visit = new BeforeDark('grocery', 42);
    visit.start('records');
    visit.noise = 3;
    expect(visit.canDistract(0)).toBe(false);
    expect(visit.distract(3)).toBe(true);
    expect(visit.minutes).toBe(60);
    expect(visit.left).toBe(2);
    expect(visit.score).toBe(0);
    expect(visit.noise).toBe(3);
    visit.start('records');
    visit.noise += 3;
    expect(visit.left).toBe(0);
    expect(visit.distract(3)).toBe(false);
    expect(visit.minutes).toBe(30);
    const short = new BeforeDark('post', 9);
    short.start('a');
    short.noise = 3;
    short.spend(1);
    expect(short.distract(3)).toBe(false);
    expect(short.minutes).toBe(69);
    short.start('a');
    expect(short.left).toBe(0);
    expect(short.distract(3)).toBe(false);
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
