import { afterEach, expect, it, vi } from 'vitest';
import { DEVICES } from '../src/core/data/devices';
import { LAST_NIGHT } from '../src/core/data/waves';
import { MOON_NIGHT } from '../src/core/epics';
import { daylightAt, drawRoofShadow, moonPhase, roofOutline, yardSun } from '../src/render/sky';
import { HOUSE_CENTER } from '../src/core/map';
import { newGame } from '../src/core/game';
import { SECTOR_IDS } from '../src/core/types';
import { THRESHOLDS, VISIBLE_DOORS } from '../src/house-layout';
import { actorLight, applyDayGrade, applyDaylight, applyNight, moonRay } from '../src/render/lighting';
import { BarnMoth } from '../src/render/house-reactions';
import { project } from '../src/render/projection';
import { houseOffset } from '../src/render/registration';
import { houseLights, indoorShotLights } from '../src/render/world';

afterEach(() => vi.unstubAllGlobals());

it('peaks at the pack encounter and reverses the lit limb afterwards', () => {
  expect(moonPhase(MOON_NIGHT)).toEqual({ lit: 1, waning: false });
  for (let day = 1; day <= LAST_NIGHT; day++) {
    const { lit, waning } = moonPhase(day);
    expect(waning).toBe(day > MOON_NIGHT);
    expect(lit).toBeGreaterThan(0);
    if (day < MOON_NIGHT) expect(lit).toBeLessThan(moonPhase(day + 1).lit);
    if (day > MOON_NIGHT) expect(lit).toBeLessThan(moonPhase(day - 1).lit);
  }
});

it('moves the roof shadow across the yard between dawn and blue hour', () => {
  const morning = daylightAt(0), noon = daylightAt(.5), evening = daylightAt(.85);
  expect(morning).toMatchObject({ dawn: 1, sunset: 0, twilight: 0 });
  expect(noon).toMatchObject({ dawn: 0, sunset: 0, twilight: 0 });
  expect(evening.sunset).toBeGreaterThan(.9);
  expect(morning.shadowX * evening.shadowX).toBeLessThan(0);
  for (const sun of [morning, evening]) {
    expect(Math.hypot(sun.shadowX, sun.shadowY)).toBeGreaterThan(Math.hypot(noon.shadowX, noon.shadowY));
  }
  expect(daylightAt(1).twilight).toBe(1);
});

it('keeps the midday shadow at the masonry and its outline convex as the sun crosses the roof', () => {
  for (const rot of [0, 1] as const) {
    for (let step = 0; step <= 48; step++) {
      const sun = yardSun(rot, step / 48);
      const outline = roofOutline(sun.x * 246, sun.y * 246);
      expect(outline.length).toBeGreaterThanOrEqual(4);
      if (step === 24) {
        // The painted foundation ends 32–40px below centre. The old grid corner reached 59px.
        expect(Math.max(...outline.map(([, y]) => y))).toBeLessThan(45);
      }
      for (let i = 0; i < outline.length; i++) {
        const [ax, ay] = outline[i]!, [bx, by] = outline[(i + 1) % outline.length]!;
        for (const [x, y] of [...outline, [-132, 0], [132, 0], [0, -32], [0, 32]] as const) {
          expect((bx - ax) * (y - ay) - (by - ay) * (x - ax)).toBeGreaterThanOrEqual(-1e-8);
        }
      }
    }
  }
});

it('lays the whole roof shadow from a small outline, whose stretched edges are soft, and outlines a still sun once', () => {
  const points: [number, number][] = [];
  const small = { width: 0, height: 0, getContext: () => ink };
  const ink = { canvas: small, setTransform: vi.fn(), clearRect: vi.fn(), createLinearGradient: () => ({ addColorStop: vi.fn() }),
    beginPath: vi.fn(), lineTo: (x: number, y: number) => points.push([x, y]), closePath: vi.fn(), fill: vi.fn() };
  vi.stubGlobal('document', { createElement: () => small });
  const output = { save: vi.fn(), restore: vi.fn(), drawImage: vi.fn() };
  const lay = (rot: 0 | 1, zoom: number, progress: number) => {
    const view = { rot, zoom, cx: 9, cy: 12, x: 25, y: 30, w: 602, h: 396 };
    drawRoofShadow(output as unknown as CanvasRenderingContext2D, view, progress);
    const [, x, y, w, h] = output.drawImage.mock.lastCall!, house = project(view, HOUSE_CENTER.x, HOUSE_CENTER.y);
    return { left: (x - house.x) / zoom, top: (y - house.y) / zoom, right: (x + w - house.x) / zoom, bottom: (y + h - house.y) / zoom };
  };
  for (const [rot, zoom] of [[0, .72], [1, 1.7]] as const) for (let step = 0; step < 48; step++) {
    const laid = lay(rot, zoom, step / 48);
    const soft = (laid.right - laid.left) / small.width;
    expect(soft).toBeGreaterThan(8);
    expect((laid.bottom - laid.top) / small.height).toBeCloseTo(soft);
    for (const [x, y] of points.splice(0)) {
      expect(Math.min(x - laid.left, laid.right - x, y - laid.top, laid.bottom - y)).toBeGreaterThan(soft);
    }
  }
  lay(1, 1.7, 47 / 48);
  expect(points).toEqual([]);
  lay(0, 1.7, 47 / 48);
  expect(points).not.toEqual([]);
});

it('casts yard objects along the roof shadow on either side of the house', () => {
  for (const rot of [0, 1] as const) {
    const view = { x: 25, y: 30, cx: 12, cy: 7, w: 600, h: 400, zoom: 1.23, rot };
    const base = project(view, 11, 11);
    for (const progress of [0, .3, .5, .82, 1]) {
      const { shadowX, shadowY } = daylightAt(progress);
      const ridge = project(view, 11 + shadowX, 11 + shadowY);
      const sun = yardSun(rot, progress);
      const dx = ridge.x - base.x, dy = ridge.y - base.y;
      expect(sun.x * dy - sun.y * dx).toBeCloseTo(0);
      expect(sun.x * dx + sun.y * dy).toBeGreaterThan(0);
      expect(sun.strength).toBe(progress === 1 ? 0 : 1);
    }
  }
});

it('projects the floodlight pool out to the same world radius along both screen axes', () => {
  const gradient = () => ({ addColorStop: vi.fn() });
  const map = { createLinearGradient: gradient, createRadialGradient: gradient, fillRect: vi.fn(),
    save: vi.fn(), restore: vi.fn(), translate: vi.fn(), scale: vi.fn(), beginPath: vi.fn(), arc: vi.fn(), fill: vi.fn() };
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => map }) });
  const output = { save: vi.fn(), restore: vi.fn(), beginPath: vi.fn(), rect: vi.fn(), clip: vi.fn(), drawImage: vi.fn() };
  const light = { gx: 6.5, gy: 14.5, radius: DEVICES.floodlight.radius, color: 'white' };
  for (const rot of [0, 1] as const) for (const zoom of [.55, 1.25]) {
    const view = { rot, zoom, cx: 7, cy: 14, x: 12, y: 8, w: 640, h: 400 };
    applyNight(output as unknown as CanvasRenderingContext2D, view, [light]);
    const [lightMap] = output.drawImage.mock.lastCall!;
    const [, , r] = map.arc.mock.lastCall!;
    const [sx, sy] = map.scale.mock.lastCall!;
    const diagonal = light.radius / Math.SQRT2;
    const centre = project(view, light.gx, light.gy);
    const edgeX = project(view, light.gx + diagonal, light.gy - diagonal);
    const edgeY = project(view, light.gx + diagonal, light.gy + diagonal);
    expect(r * sx * view.w / lightMap.width).toBeCloseTo(Math.abs(edgeX.x - centre.x));
    expect(r * sy * view.h / lightMap.height).toBeCloseTo(Math.abs(edgeY.y - centre.y));
  }
});

it('reverses shadows across cameras and fades the lamp at the edge of its pool', () => {
  const lamp = { x: 8, y: 17, radius: DEVICES.floodlight.radius, intensity: 1 };
  const sample = (rot: 0 | 1, distance: number) => actorLight(rot, moonRay({ rot }, MOON_NIGHT, .5, 1),
    [lamp], { x: lamp.x + distance, y: lamp.y }).casts;
  const front = sample(0, 1);
  expect(front).toHaveLength(2);
  expect(front[0]!.reach.x).toBeGreaterThan(0);
  expect(front[0]!.alpha).toBeGreaterThan(front[1]!.alpha);
  expect(sample(1, 1)).toEqual(front.map(({ alpha, reach }) => ({ alpha, reach: { x: -reach.x, y: -reach.y } })));
  const outside = sample(0, lamp.radius);
  expect(outside).toHaveLength(1);
  expect(sample(0, 0)).toEqual(outside);
  expect(sample(0, lamp.radius - .01)[0]!.alpha).toBeLessThan(.001);
  expect(moonRay({ rot: 0 }, MOON_NIGHT, .5, 0).alpha).toBe(0);
});

it('keeps skylight, dawn and sunset at the same yard point across camera cuts', () => {
  type Gradient = [number, number, number, number];
  const gradient = () => ({ addColorStop: vi.fn() });
  const linear = () => vi.fn((..._ends: Gradient) => gradient());
  const map = { createLinearGradient: linear(), fillRect: vi.fn() };
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => map }) });
  const output = { save: vi.fn(), restore: vi.fn(), beginPath: vi.fn(), rect: vi.fn(), clip: vi.fn(), drawImage: vi.fn(),
    createLinearGradient: linear(), createRadialGradient: gradient, fillRect: vi.fn() };
  const ctx = output as unknown as CanvasRenderingContext2D;
  const positions: number[][] = [];
  const amount = ([x0, y0, x1, y1]: Gradient, x: number, y: number) => {
    const dx = x1 - x0, dy = y1 - y0;
    return ((x - x0) * dx + (y - y0) * dy) / (dx * dx + dy * dy);
  };
  for (const [rot, cx, cy, zoom] of [[0, 10, 4, .72], [0, 14, 16, 1.22], [1, 8, 12, 1.1], [1, 12, 9, .88]] as const) {
    const view = { rot, zoom, cx, cy, x: 25, y: 30, w: 602, h: 396 };
    applyNight(ctx, view, [], 0, 1);
    const [sky, dawn] = map.createLinearGradient.mock.calls.slice(-2);
    applyDaylight(ctx, view, .82, []);
    const dusk = output.createLinearGradient.mock.lastCall!;
    const point = project(view, 8.5, 14.5);
    const x = (point.x - view.x) * .5, y = (point.y - view.y) * .5;
    positions.push([amount(sky!, x, y), amount(dawn!, x, y), amount(dusk, point.x, point.y)]);
    applyDayGrade(ctx, view, .82);
    expect(output.createLinearGradient.mock.lastCall).toEqual([view.x, view.y, view.x + .75 * view.w, view.y + view.h]);
  }
  for (const position of positions) {
    position.forEach((value, i) => expect(value).toBeCloseTo(positions[0]![i]!, 9));
    expect(position[1]! + position[2]!).toBeCloseTo(1);
  }
});

it('lights an indoor shot at its own painted doorway on the feeds that can see it', () => {
  for (const sector of SECTOR_IDS) for (const rot of [0, 1] as const) {
    const lights = indoorShotLights(rot, sector, .10, false);
    if (VISIBLE_DOORS[rot].includes(sector)) {
      const sill = THRESHOLDS[sector];
      expect(lights.find(light => !light.round)).toMatchObject({ gx: sill.gx, gy: sill.gy });
      expect(lights.filter(light => light.glow)).toHaveLength(2);
    } else {
      expect(lights).toEqual([]);
    }
    expect(indoorShotLights(rot, sector, .7, true)).toEqual([]);
  }
});

it('projects the light from the moving barn glass on the facade that owns it', () => {
  const { barricades } = newGame(8).yard;
  const visitor = new BarnMoth();
  visitor.knock(3);
  const swing = visitor.lantern(3.08, false);
  const lamp = houseLights(0, barricades, 1, swing).find(light => light.intensity !== undefined);
  expect(lamp).toMatchObject({ ...houseOffset(0, swing.x, swing.y), intensity: swing.intensity });
  expect(lamp?.dx).not.toBe(houseLights(0, barricades).at(-1)?.dx);
  expect(houseLights(1, barricades, 1, swing)).toEqual(houseLights(1, barricades));
});
