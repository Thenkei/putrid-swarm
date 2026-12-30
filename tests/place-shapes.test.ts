import { describe, expect, it } from 'vitest';
import { LOCATIONS } from '../src/core/data/locations';
import { PLACE_SHAPES } from '../src/scenes/place-shapes';
import type { PlaceOutline } from '../src/scenes/place-things';

/** How fine the paintings are swept for a spot that two outlines share (percent). */
const STEP = .25;

function holds(outline: PlaceOutline, x: number, y: number): boolean {
  let inside = false;
  outline.forEach((a, i) => {
    const b = outline[(i + 1) % outline.length]!;
    if (a[1] > y !== b[1] > y && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
  });
  return inside;
}

/** A spot that both outlines hold, or null: where one is lit it would run over the other. */
function shared(a: PlaceOutline, b: PlaceOutline): [number, number] | null {
  const [x0, x1, y0, y1] = [0, 1].flatMap(axis => [
    Math.max(...[a, b].map(outline => Math.min(...outline.map(p => p[axis]!)))),
    Math.min(...[a, b].map(outline => Math.max(...outline.map(p => p[axis]!)))),
  ]) as [number, number, number, number];
  for (let x = x0 + STEP / 2; x < x1; x += STEP) for (let y = y0 + STEP / 2; y < y1; y += STEP) if (holds(a, x, y) && holds(b, x, y)) return [x, y];
  return null;
}

/** Outlines of one thing at different times: only one of each row is ever on the painting. */
const INSTEAD = [['workbench', 'workbench-one-arm'], ['rack-floor', 'rack-floor-0', 'rack-floor-1', 'rack-floor-2', 'rack-floor-3', 'rack-backroom'], ['cell', 'cell-open']];
/** What lies on another thing, in the middle of it: the accounts on the counter. */
const LAID_ON = ['book counter'];
/** The cell keeps its whole outline while the rack stands on the floor, and gives up its door once the rack is behind it. */
const NEVER_TOGETHER = [...INSTEAD.flatMap(row => row.flatMap(a => row.filter(b => b !== a).map(b => a + ' ' + b))), 'cell rack-backroom'];

describe('the outlines of the things of each place', () => {
  it('are traced for everything that is searched there', () => {
    for (const place of Object.values(LOCATIONS)) {
      for (const { key } of place.spots) expect(PLACE_SHAPES[place.plate]?.[key]?.length, place.plate + ' ' + key).toBeGreaterThan(2);
    }
  });

  it.each(Object.keys(PLACE_SHAPES))('keep off one another in %s', plate => {
    const shapes = Object.entries(PLACE_SHAPES[plate]!);
    for (const [i, [a, first]] of shapes.entries()) {
      for (const [b, second] of shapes.slice(i + 1)) {
        const pair = [a + ' ' + b, b + ' ' + a];
        if (pair.some(names => LAID_ON.includes(names) || NEVER_TOGETHER.includes(names))) continue;
        expect(shared(first, second), plate + ': ' + pair[0]).toBeNull();
      }
    }
  });

  it('leave Hugo out of the bench he stands at, with one arm or two', () => {
    const { workbench, 'workbench-one-arm': oneArm } = PLACE_SHAPES.plate_loc_garage!;
    for (const bench of [workbench!, oneArm!]) {
      expect(holds(bench, 29.5, 38)).toBe(false);
      expect(holds(bench, 38.5, 38)).toBe(true);
    }
  });

  it('follow the gap the crossbow has left on the rack', () => {
    const police = PLACE_SHAPES.plate_loc_police!;
    /** The top of each parcel. */
    const heads = [[39.8, 49.1], [41.8, 49.6], [43.4, 50], [44.9, 50.5]] as const;
    const kept = (key: string) => heads.map(([x, y]) => holds(police[key]!, x, y));
    expect(kept('rack-floor')).toEqual([true, true, true, true]);
    for (const gap of [0, 1, 2, 3]) expect(kept('rack-floor-' + gap)).toEqual(heads.map((_, i) => i !== gap));
  });
});
