import { expect, it } from 'vitest';
import { detectContact, DetectorScan, detectorReading, hasDetector, SCAN_SECONDS, settleScan, trapDistance } from '../src/core/dead-channel';
import { LOCATIONS } from '../src/core/data/locations';
import { newGame, prepareSearch, travelTo } from '../src/core/game';
import { outageFor } from '../src/core/orchard';
import { deserialize, serialize } from '../src/core/save';

it('can recover the detector before the orchard outage and keeps it in the campaign save', () => {
  const outing = travelTo(newGame(12), 'hardware');
  if (!outing.ok) throw new Error('Hardware shop should be open');
  const index = LOCATIONS.hardware.spots.findIndex(spot => spot.key === 'detector');
  const attempt = prepareSearch(outing.value.state, index);
  if (!attempt.ok) throw new Error('Detector should be searchable');
  expect(hasDetector(attempt.value.failure)).toBe(false);
  const saved = deserialize(serialize(attempt.value.success.state))!;
  expect(hasDetector(saved)).toBe(true);
  expect(outageFor({ ...saved, day: 2 })?.sector).toBe('verger');
});

it('reads only the nearest living contact in range in the offline sector', () => {
  const dead = { alive: false, x: 8.5, y: 10.5 };
  const outside = { alive: true, x: 9.5, y: 7.5 };
  const far = { alive: true, x: 0.5, y: 16.5 };
  const approach = { alive: true, x: 5.5, y: 10.5 };
  expect(detectContact('verger', [dead, outside, far])).toBeNull();
  expect(detectContact('verger', [approach, dead, outside, far])).toBe(3);
});

it('uses the same door and whole-cell scale for a trap centre and a moving contact', () => {
  for (const [x, y] of [[5, 10], [4, 7], [3, 8], [1, 5]] as const) {
    const d = detectContact('verger', [{ alive: true, x: x + .5, y: y + .5 }]);
    expect(d).not.toBeNull();
    expect(trapDistance('verger', { x, y })).toBe(Math.round(d!));
  }
  expect(trapDistance('verger', { x: 4, y: 7 })).toBe(5);
});

it('follows only the original door for ten seconds and records the closest reading across camera changes', () => {
  const scan = new DetectorScan('verger', 11);
  const approach = { alive: true, x: 4.5, y: 10.5 };
  const elsewhere = { alive: true, x: 10.5, y: 13.5 };
  scan.sample(11, [approach, elsewhere]);
  expect(scan.distance).toBe(4);
  scan.sample(13, [elsewhere]);
  expect(scan.distance).toBeNull();
  scan.sample(11 + SCAN_SECONDS - .01, [{ ...approach, x: 6.3 }]);
  expect(scan.distance).toBeCloseTo(2.2);
  scan.sample(11 + SCAN_SECONDS, [{ ...approach, x: 8.5 }]);
  expect(scan.distance).toBeNull();
  expect(scan.closest).toBe(2);
  const base = newGame(12);
  const dawn = settleScan({ ...base, inventory: { ...base.inventory, battery: 2 } }, scan);
  expect(dawn.inventory.battery).toBe(1);
  expect(detectorReading(deserialize(serialize(dawn))!)).toBe(2);
});

it('distinguishes silence, a contact against the door, and older or malformed records', () => {
  const base = newGame(12);
  const stocked = { ...base, inventory: { ...base.inventory, battery: 1 } };
  const scan = new DetectorScan('verger', 0);
  expect(detectorReading(settleScan(stocked))).toBeUndefined();
  expect(detectorReading(settleScan(stocked, scan))).toBeNull();
  scan.sample(5, [{ alive: true, x: 8.5, y: 10.5 }]);
  const dawn = settleScan(stocked, scan);
  expect(detectorReading(dawn)).toBe(0);
  for (const n of [-2, 1.5, 10, NaN])
    expect(detectorReading({ flags: { ...dawn.flags, 'detector:nearest': n } })).toBeUndefined();
});
