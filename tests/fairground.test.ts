import { describe, expect, it } from 'vitest';
import { PUZZLE_LEVELS, type PuzzleLevel } from '../src/core/difficulty';
import { BRAKE, COURSE, courseStep, GATE_WINDOW, gateBand, gateCentre, gateResult } from '../src/core/fairground';

// Walk the full course, including past the closing edge. The band keeps moving
// in real time while the marker follows the heifer, even during a brake.
function pass(level: PuzzleLevel, gate: number, brakeAt: number, frame: number) {
  const { seconds } = COURSE[gate]!;
  let time = 0, progress = 0, left: number = BRAKE.duration;
  const caught: number[] = [];
  while (progress < 1) {
    const step = courseStep(frame, left, time >= brakeAt);
    left = step.left;
    progress += step.elapsed / seconds;
    time += frame;
    if (gateResult(progress, gateBand(level, gate, time)) === 'caught') caught.push(time);
  }
  return { entered: caught[0]!, exited: caught.at(-1)!, duration: caught.length * frame };
}

describe('the heifer and the sliding latches', () => {
  it('rewards the moving centre without shrinking the ordinary catch', () => {
    for (const level of PUZZLE_LEVELS) for (const gate of [0, 1]) for (const at of [0, .35, 1.2, 2.4]) {
      const band = gateBand(level, gate, at);
      for (const fraction of [0, .32, .34, .5, .66, .68, 1]) {
        const x = band.opens + (band.closes - band.opens) * fraction;
        expect(gateResult(x, band)).toBe('caught');
        expect(gateCentre(x, band)).toBe(fraction > 1 / 3 && fraction < 2 / 3);
      }
    }
    const braked = courseStep(2, BRAKE.duration + BRAKE.bonus, true);
    expect(braked.left).toBe(0);
    expect(courseStep(2, BRAKE.duration, true).elapsed - braked.elapsed).toBeCloseTo(.5 * (1 - BRAKE.speed));
  });

  it('keeps the original fixed stripes for the opening days and the untimed course', () => {
    for (const [i, gate] of COURSE.entries()) {
      for (const time of [-.55, 0, 1, 4]) expect(gateBand(0, i, time)).toEqual({ ...GATE_WINDOW, slide: 0 });
      // Page Up on the guide advances by ten percentage points each time.
      expect(gateResult(20 / (gate.to - gate.from), gateBand(0, i, 0))).toBe('caught');
    }
  });

  it.each([1, 2] as const)('starts early, moves away, then comes towards her at level %i', level => {
    expect(gateBand(level, 0, 0).opens).toBeLessThan(GATE_WINDOW.opens);
    expect(gateBand(level, 0, 1).slide).toBe(0);
    expect(gateBand(level, 1, 1).opens).toBeGreaterThan(gateBand(level, 1, 0).opens);
    expect(gateBand(level, 2, 1).opens).toBeLessThan(gateBand(level, 2, 0).opens);
    for (const [i, gate] of COURSE.entries()) {
      expect(gateBand(level, i, -1)).toEqual(gateBand(level, i, 0));
      expect(gateBand(level, i, 10)).toEqual(gateBand(level, i, gate.seconds));
      for (const time of [0, .35, 1.1, gate.seconds]) {
        const band = gateBand(level, i, time);
        expect(band.opens).toBeGreaterThan(0);
        expect(band.closes).toBeLessThan(1);
        expect(band.slide).toBeLessThan(BRAKE.speed);
        expect(gateResult(band.opens - .001, band)).toBe('early');
        expect(gateResult(band.opens, band)).toBe('caught');
        expect(gateResult(band.closes, band)).toBe('caught');
        expect(gateResult(band.closes + .001, band)).toBe('late');
      }
    }
  });

  it('tightens each gate but leaves one uninterrupted chance even with an early or late brake', () => {
    for (const [i, gate] of COURSE.entries()) {
      let previous = Infinity;
      for (const level of PUZZLE_LEVELS) {
        const regular = pass(level, i, Infinity, .005);
        expect(regular.duration).toBeLessThan(previous);
        previous = regular.duration;
        const onApproach = pass(level, i, regular.entered - .08, .005);
        expect(onApproach.duration).toBeGreaterThan(regular.duration);
        for (const brake of [0, gate.seconds / 3, gate.seconds / 2, gate.seconds * .7, Infinity]) {
          const fine = pass(level, i, brake, .005);
          const slow = pass(level, i, brake, .05);
          expect(slow.duration).toBeGreaterThanOrEqual(.3);
          expect(slow.exited - slow.entered + .05).toBeCloseTo(slow.duration, 6);
          expect(Math.abs(slow.entered - fine.entered)).toBeLessThan(.11);
        }
      }
    }
  });

  it('rewards waiting for the receding latch, but braking early for the one coming towards her', () => {
    const away = pass(2, 1, Infinity, .005), toward = pass(2, 2, Infinity, .005);
    const brakeEarly = (gate: number, entry: number) => pass(2, gate, entry - .2, .005).duration;
    expect(brakeEarly(1, away.entered)).toBeLessThan(away.duration);
    expect(brakeEarly(2, toward.entered)).toBeGreaterThan(toward.duration);
  });
});
