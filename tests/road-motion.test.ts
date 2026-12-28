import { expect, it } from 'vitest';
import { Suspension } from '../src/render/road/suspension';

it('turns the wagon into a lane change, carries its weight and straightens as it settles', () => {
  const wagon = new Suspension(undefined, 10);
  const loaded = new Suspension({ scrap: 5, wood: 5 }, 10);
  const first = wagon.update(.12, 1.2, 10, 1, 0);
  const heavy = loaded.update(.12, 1.2, 10, 1, 0);
  expect(wagon.heading).toBeLessThan(0);
  expect(wagon.steering).toBeLessThan(0);
  expect(first.roll).toBeGreaterThan(0);
  expect(heavy.bounce).toBeLessThan(first.bounce);
  expect(loaded.lane).toBeLessThan(wagon.lane);
  expect(loaded.update(0, 1.2, 10, -1, 0)).toEqual(heavy);
  for (let frame = 1; frame <= 60; frame++) {
    loaded.update(.05, 1.2 + .5 * frame, 10, -1, 0);
    expect(loaded.lane).toBeGreaterThanOrEqual(1.03 - 1.52);
    expect(loaded.lane).toBeLessThanOrEqual(1.03 + 1.52);
  }
  expect(loaded.lane).toBeCloseTo(1.03 - 1.52, 5);
  expect(loaded.heading).toBeCloseTo(0, 5);
  expect(loaded.steering).toBeCloseTo(0, 5);
});

it('tracks the same path across frame rates and releases the brakes at a steady speed', () => {
  const drive = (fps: number) => {
    const wagon = new Suspension({ battery: 3 }, 12);
    for (let i = 1; i <= fps; i++) wagon.update(1 / fps, 12 * i / fps, 12, i <= fps / 2 ? 1 : 0, 0);
    return wagon;
  };
  const wagon = drive(30);
  expect(wagon.lane).toBeCloseTo(drive(120).lane, 8);
  const stop = wagon.update(.06, 12.6, 9, 0, 0);
  expect(stop.brake).toBeGreaterThan(0);
  expect(stop.pitch).toBeLessThan(0);
  for (let i = 0; i < 60; i++) wagon.update(.05, 13 + i * .45, 9, 0, 0);
  expect(wagon.update(0, 40, 9, 0, 0).brake).toBeCloseTo(0, 5);
});
