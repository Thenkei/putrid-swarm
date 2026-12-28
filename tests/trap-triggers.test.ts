// How the traps move when they go off: the sprung parts, the horn's blasts and the lamp's switch-on.
// Each is a pure function of the simulation's own clock, so it can be checked without a canvas.

import { afterEach, describe, expect, it, vi } from 'vitest';
import { sprungStroke } from '../src/render/defenses';
import { floodlightOutput } from '../src/render/lighting';
import { HORN_BLAST, hornDrive } from '../src/render/trap-fx';

const samples = (from: number, to: number, step = 1 / 240) => Array.from({ length: Math.round((to - from) / step) + 1 }, (_, i) => from + i * step);

describe('sprung traps', () => {
  it('start from the height the armed painting holds them at', () => {
    expect(sprungStroke('spikes', 0).rise).toBeCloseTo(.18, 5);
    // The barrier's planks are already cocked half up: its stroke never first falls flat.
    expect(sprungStroke('barrier', 0).rise).toBeGreaterThan(.55);
    for (const age of samples(0, .6)) expect(sprungStroke('barrier', age).rise).toBeGreaterThan(.55);
  });

  it('reach their stop fast, rebound past it and ring down before the fired painting takes over', () => {
    for (const type of ['spikes', 'barrier'] as const) {
      const ages = samples(0, .6);
      const rises = ages.map((age) => sprungStroke(type, age).rise);
      const stop = ages[rises.findIndex((r) => r >= 1)]!;
      expect(stop).toBeLessThan(.13);
      expect(Math.max(...rises)).toBeGreaterThan(1.05);
      // The cut layers are drawn for .55 s; after that the painting is shown whole.
      expect(Math.abs(sprungStroke(type, .55).rise - 1)).toBeLessThan(.01);
      expect(sprungStroke(type, .55).thump).toBeLessThan(.01);
    }
  });

  it('move continuously from one frame to the next', () => {
    for (const type of ['spikes', 'barrier'] as const) {
      const ages = samples(0, .6, 1 / 600);
      for (let i = 1; i < ages.length; i++) {
        expect(Math.abs(sprungStroke(type, ages[i]!).rise - sprungStroke(type, ages[i - 1]!).rise)).toBeLessThan(.06);
      }
    }
  });
});

describe('horn blasts', () => {
  it('kick at the start of every blast and once more on its echo, and hum in between', () => {
    expect(hornDrive(0)).toBeCloseTo(1, 5);
    expect(hornDrive(HORN_BLAST.period)).toBeCloseTo(1, 5);
    const before = hornDrive(HORN_BLAST.echo - .001);
    expect(hornDrive(HORN_BLAST.echo + .001)).toBeGreaterThan(before + .4);
    expect(hornDrive(HORN_BLAST.period - .01)).toBeLessThan(.05);
    expect(hornDrive(-.1)).toBe(0);
  });
});

describe('floodlight switch-on', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('catches, drops out and catches again before it warms up to full', () => {
    const at = (age: number) => floodlightOutput(age).intensity;
    expect(at(0)).toBeGreaterThan(.3);
    expect(at(.08)).toBeLessThan(.1);
    expect(at(.14)).toBeGreaterThan(.5);
    expect(at(.19)).toBeLessThan(.1);
    expect(at(.5)).toBeCloseTo(1, 5);
  });

  it('comes on steadily at full output under reduced motion', async () => {
    vi.resetModules();
    vi.stubGlobal('window', { matchMedia: () => ({ matches: true }) });
    const calm = await import('../src/render/lighting');
    for (const age of samples(0, .5, .01)) expect(calm.floodlightOutput(age).intensity).toBe(1);
  });
});
