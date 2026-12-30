import { expect, it } from 'vitest';
import { nightClockLabel, nightTimestamp } from '../src/core/game';

/** Seconds since the desk was taken over, at 21:00. */
const elapsed = (stamp: string) => {
  const [h, m, s] = stamp.split(':').map(Number) as [number, number, number];
  return ((h + 3) % 24) * 3600 + m * 60 + s;
};

it('stamps the hour of the desk to the second, and never goes back', () => {
  const steps = 40_000;
  let last = -1;
  for (let i = 0; i <= steps; i++) {
    const stamp = nightTimestamp(i / steps);
    expect(stamp.startsWith(nightClockLabel(i / steps) + ':')).toBe(true);
    expect(elapsed(stamp)).toBeGreaterThanOrEqual(last);
    last = elapsed(stamp);
  }
  expect(nightTimestamp(1)).toBe('06:00:00');
});
