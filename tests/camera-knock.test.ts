import { afterEach, expect, it, vi } from 'vitest';
import { ENTRIES } from '../src/core/map';
import type { SimEvent } from '../src/core/night';
import { SECTOR_IDS } from '../src/core/types';
import * as motion from '../src/engine/motion';
import { CameraKnock, knockOf, swing } from '../src/render/camera-knock';
import { cameraView, project } from '../src/render/projection';

afterEach(() => vi.restoreAllMocks());

const monitor = { x: 10, y: 54, w: 886, h: 500 };
const breach = (sector: 'portail' | 'arriere'): SimEvent => ({ type: 'breach', sector });
/** How far down the screen the door of that side goes, `age` seconds after the event. */
const drop = (knock: CameraKnock, sector: 'portail' | 'arriere', time: number, zoom = 1) => {
  const still = cameraView(sector, monitor, zoom), { x, y } = ENTRIES[sector];
  const was = project(still, x, y), now = project(knock.frame(still, sector, time), x, y);
  expect(now.x).toBeCloseTo(was.x, 9);
  return now.y - was.y;
};

it.each(['portail', 'arriere'] as const)('drops the picture of the %s straight down, then lets it settle', sector => {
  const knock = new CameraKnock();
  knock.feel(breach(sector), 5);
  expect(drop(knock, sector, 4.99)).toBe(0);
  expect(drop(knock, sector, 5)).toBeCloseTo(4.2);
  // The same blow, seen on the small monitor.
  expect(drop(knock, sector, 5, .4)).toBeCloseTo(4.2 * .4);
  const path = Array.from({ length: 25 }, (_, i) => drop(knock, sector, 5 + i / 60));
  expect(Math.min(...path)).toBeLessThan(-1);
  expect(Math.max(...path.slice(12).map(Math.abs))).toBeLessThan(.5);
  expect(path.at(-1)).toBe(0);
});

it('hands back the very same framing when nothing shakes it', () => {
  const knock = new CameraKnock(), view = cameraView('portail', monitor, 1.22);
  expect(knock.frame(view, 'portail', 1)).toBe(view);
  knock.feel(breach('portail'), 1);
  expect(knock.frame(view, 'portail', 1)).not.toBe(view);
  expect(knock.frame(view, 'portail', 2)).toBe(view);
});

it('stays still for whoever asked for reduced motion', () => {
  vi.spyOn(motion, 'calmMotion').mockReturnValue(true);
  const knock = new CameraKnock(), view = cameraView('portail', monitor, 1.22);
  knock.feel(breach('portail'), 1);
  expect(knock.frame(view, 'portail', 1)).toBe(view);
});

it('reaches the other cameras through the walls, weaker', () => {
  const knock = new CameraKnock();
  knock.feel(breach('portail'), 0);
  const here = drop(knock, 'portail', 0), behind = drop(knock, 'arriere', 0);
  expect(behind).toBeGreaterThan(0);
  expect(behind).toBeLessThan(here / 2);
});

it('is not cut short by a lighter blow in the same instant', () => {
  const knock = new CameraKnock();
  knock.feel({ type: 'moped_blast', sector: 'portail', kills: 4 }, 0);
  knock.feel({ type: 'barricade_hit', sector: 'portail', damage: 26 }, .02);
  expect(drop(knock, 'portail', 0)).toBeCloseTo(8);
  // Once the blast has died down, the ram is felt for itself.
  knock.feel({ type: 'barricade_hit', sector: 'portail', damage: 26 }, .5);
  expect(drop(knock, 'portail', .5)).toBeCloseTo(2.57);
});

it('answers to weight only', () => {
  for (const sector of SECTOR_IDS) {
    expect(knockOf({ type: 'barricade_hit', sector, damage: 7 })).toBeNull();
    expect(knockOf({ type: 'barricade_hit', sector, damage: 45 })!.force).toBeGreaterThan(knockOf({ type: 'barricade_hit', sector, damage: 26 })!.force);
  }
  const empty = { type: 'log_contact', deviceId: 1, x: 10.5, y: 14.5 } as const;
  expect(knockOf(empty)).toBeNull();
  expect(knockOf({ type: 'device_broken', deviceId: 1, device: 'fence', x: 10, y: 14 })).toBeNull();
  expect(knockOf({ type: 'device_broken', deviceId: 1, device: 'barrier', x: 10, y: 14 })).toMatchObject({ sector: 'portail' });
  expect(swing(-.01)).toBe(0);
  expect(swing(0)).toBe(1);
  expect(swing(10)).toBe(0);
});
