import { describe, expect, it } from 'vitest';
import { BRAKING_SECONDS, roadMotion } from '../src/core/journey';
import { roadCamera } from '../src/render/country-road';

/** A whole drive, picture by picture: where the wagon stands beside its usual place. */
function drive(seconds: number, listened = 0) {
  const whole = roadMotion(seconds, true).remaining;
  return Array.from({ length: Math.round(seconds * 60) + 1 }, (_, i) => {
    const { remaining } = roadMotion(seconds - i / 60, true);
    return { remaining, ...roadCamera(whole - remaining + listened, remaining) };
  });
}

describe('the picture that follows the wagon', () => {
  // The shortest way home, a trip with the radio on, and one that ends at somebody's window.
  const trips = [3.6 + BRAKING_SECONDS, 8.4 + BRAKING_SECONDS, 9 + BRAKING_SECONDS];

  it('lets it come up into the picture, then wander there, without ever losing it', () => {
    for (const seconds of trips) {
      const pictures = drive(seconds);
      expect(pictures[0]!.ahead).toBeLessThan(-150);
      expect(Math.min(...pictures.map(p => p.ahead))).toBeGreaterThan(-240);
      expect(Math.max(...pictures.map(p => p.ahead))).toBeLessThan(60);
      expect(Math.max(...pictures.map(p => Math.abs(p.lane)))).toBeLessThan(10);
    }
    const cruise = drive(20).filter(p => p.remaining > 40).slice(180).map(p => p.ahead);
    expect(Math.max(...cruise) - Math.min(...cruise)).toBeGreaterThan(40);
  });

  it('moves it by less than two pixels from one picture to the next', () => {
    for (const seconds of trips) {
      const pictures = drive(seconds);
      pictures.slice(1).forEach((p, i) => {
        expect(Math.abs(p.ahead - pictures[i]!.ahead)).toBeLessThan(2);
        expect(Math.abs(p.lane - pictures[i]!.lane)).toBeLessThan(.5);
      });
    }
  });

  it('stops it exactly where a parked wagon is drawn, however long the radio was listened to', () => {
    for (const listened of [0, 137.5, 4000]) {
      const last = drive(9, listened).at(-1)!;
      expect(last.remaining).toBe(0);
      expect(Math.abs(last.ahead)).toBe(0);
      expect(Math.abs(last.lane)).toBe(0);
    }
  });
});
