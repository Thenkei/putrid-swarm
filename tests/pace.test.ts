import { expect, it } from 'vitest';
import { Pace } from '../src/engine/pace';

class Night {}
class Day {}
/** Plays `seconds` of a scene whose frames depend on the quality it is drawn at. */
function play(pace: Pace, seconds: number, frame: (pace: Pace, i: number) => { gap: number; work: number }) {
  for (let i = 0; i < seconds * 60; i++) { const { gap, work } = frame(pace, i); pace.frame(gap, work); }
}
const steady = () => ({ gap: 16.7, work: 4 });

it('leaves a machine that keeps up alone, even with a stutter now and then', () => {
  const pace = new Pace();
  pace.enter(Night);
  play(pace, 60, (_, i) => i % 40 === 0 ? { gap: 50, work: 40 } : steady());
  expect(pace.quality).toEqual({ side: 1, density: 1 });
});

it('gives up the thumbnails first when the processor is late, and keeps what helped', () => {
  const pace = new Pace();
  pace.enter(Night);
  play(pace, 30, p => p.quality.side < 1 ? { gap: 16.7, work: 11 } : { gap: 33, work: 18 });
  expect(pace.quality).toEqual({ side: .5, density: 1 });
});

it('gives up pixels when the graphics card is late', () => {
  const pace = new Pace();
  pace.enter(Night);
  play(pace, 30, p => p.quality.density < .8 ? steady() : { gap: p.quality.density < 1 ? 26 : 40, work: 3 });
  expect(pace.quality.side).toBe(1);
  expect(pace.quality.density).toBeLessThan(1);
});

it('gives everything back when the browser itself holds the rate', () => {
  const pace = new Pace();
  pace.enter(Night);
  play(pace, 120, () => ({ gap: 33.3, work: 3 }));
  expect(pace.quality).toEqual({ side: 1, density: 1 });
});

it('remembers each kind of scene, and does not blur the others', () => {
  const pace = new Pace();
  pace.enter(Night);
  play(pace, 30, p => p.quality.side < 1 ? { gap: 16.7, work: 11 } : { gap: 33, work: 18 });
  pace.enter(Day);
  expect(pace.quality).toEqual({ side: 1, density: 1 });
  pace.enter(Night);
  expect(pace.quality.side).toBe(.5);
});

it('does not count the time a window was hidden', () => {
  const pace = new Pace();
  pace.enter(Night);
  play(pace, 60, (_, i) => i % 5 === 0 ? { gap: 5000, work: 4 } : steady());
  expect(pace.quality).toEqual({ side: 1, density: 1 });
});

it('waits out a few seconds of lateness that do not come from the game', () => {
  const pace = new Pace();
  pace.enter(Day);
  // The scene is as light during the burst as before and after it.
  play(pace, 60, (_, i) => i > 600 && i < 900 && i % 4 === 0 ? { gap: 31, work: 3 } : steady());
  expect(pace.quality).toEqual({ side: 1, density: 1 });
});

it('gives the sharpness back when a long burst is over', () => {
  const pace = new Pace();
  pace.enter(Day);
  const seen = new Set<number>();
  play(pace, 120, (p, i) => { seen.add(p.quality.density); return i < 900 && i % 4 === 0 ? { gap: 31, work: 3 } : steady(); });
  expect(Math.min(...seen)).toBeLessThan(1);
  expect(pace.quality).toEqual({ side: 1, density: 1 });
});

it('tries the full quality less and less often on a machine that cannot hold it', () => {
  const pace = new Pace();
  pace.enter(Night);
  let tries = 0, before = 1;
  play(pace, 600, p => {
    if (p.quality.side === 1 && before < 1) tries++;
    before = p.quality.side;
    return p.quality.side < 1 ? { gap: 16.7, work: 11 } : { gap: 33, work: 18 };
  });
  expect(tries).toBeGreaterThan(0);
  expect(tries).toBeLessThan(6);
});

it('comes to the help of a very slow machine as soon as of another', () => {
  const pace = new Pace();
  pace.enter(Night);
  let elapsed = 0;
  // Its frames are uneven: one now and then is as long as a scene change is elsewhere.
  for (let i = 0; pace.quality.density === 1 && elapsed < 60_000; i++) { const gap = i % 6 ? 150 : 320; pace.frame(gap, 5); elapsed += gap; }
  expect(elapsed).toBeLessThan(10_000);
});
