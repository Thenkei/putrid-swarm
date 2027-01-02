import { describe, expect, it } from 'vitest';
import { HeardClock } from '../src/engine/heard-clock';

/** Plays `seconds` at `hz` pictures a second, the recording being at `heard(real time)`. */
function play(clock: HeardClock, seconds: number, hz: number, heard: (at: number) => number | null, from = 0): number {
  for (let i = 1; i <= Math.round(seconds * hz); i++) clock.step(1 / hz, heard(from + i / hz));
  return clock.time;
}

describe('the clock of a picture that goes with a recording', () => {
  it('runs by itself when nothing can be heard', () => {
    expect(play(new HeardClock(), 10, 60, () => null)).toBeCloseTo(10, 6);
  });

  it('comes to the recording without a jump when it is a little off', () => {
    for (const hz of [30, 60, 144]) for (const late of [-.08, .03]) {
      const clock = new HeardClock();
      let largest = 0;
      for (let i = 1; i <= 2 * hz; i++) {
        const before = clock.time;
        clock.step(1 / hz, i / hz + late);
        largest = Math.max(largest, Math.abs(clock.time - before - 1 / hz));
      }
      expect(clock.time).toBeCloseTo(2 + late, 2);
      expect(largest).toBeLessThan(.02);
    }
  });

  it('skips what it missed while the machine was busy', () => {
    const clock = new HeardClock();
    play(clock, 1, 60, at => at);
    // Pictures that took longer than the tenth of a second the game counts for one (engine/app.ts).
    for (let i = 1; i <= 3; i++) expect(clock.step(.1, 1 + i * .16)).toBeCloseTo(1 + i * .16, 6);
  });

  it('joins it at once when it is far, as after an hour in another tab', () => {
    const clock = new HeardClock();
    play(clock, 1, 60, at => at);
    clock.step(.1, 14);
    expect(clock.time).toBe(14);
  });

  it('goes on alone when the sound card stands still', () => {
    expect(play(new HeardClock(), 5, 60, () => 2.5)).toBeCloseTo(5, 6);
  });

  it('is not held back by a recording that is over', () => {
    const clock = new HeardClock();
    play(clock, 3, 60, at => Math.min(at, 2));
    expect(clock.time).toBeCloseTo(3, 1);
  });

  it('never goes backwards on a playhead that moves in steps', () => {
    const clock = new HeardClock();
    for (let i = 1, before = 0; i < 600; i++) {
      const now = clock.step(1 / 144, Math.floor(i / 144 * 46.875) / 46.875);
      expect(now).toBeGreaterThan(before);
      before = now;
    }
  });
});
