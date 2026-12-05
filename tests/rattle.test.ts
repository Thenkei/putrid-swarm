import { expect, it, vi } from 'vitest';
import { newGame, startNight } from '../src/core/game';
import { NIGHT_LEAD_IN } from '../src/core/data/waves';
import { NightSim, type SimEvent } from '../src/core/night';
import { ORCHARD, outageFor } from '../src/core/orchard';
import { rattleForNight, rigRattle } from '../src/core/rattle';
import { deserialize, serialize } from '../src/core/save';
import { cameraView } from '../src/render/projection';
import { drawRattle, rattleMotion } from '../src/render/rattle';

vi.mock('../src/engine/assets', () => ({ sprite: (key: string) => ({ img: key, w: 60, h: 144 }) }));
vi.mock('../src/render/shadows', () => ({ castShadow: vi.fn() }));

it('offers the wire only for the failing camera and charges once', () => {
  const fresh = newGame(42);
  expect(rigRattle(fresh, 'verger')).toBeNull();
  const state = { ...fresh, day: ORCHARD.night };
  expect(rattleForNight(state)).toBeNull();
  expect(rigRattle(state, 'grange')).toBeNull();
  expect(rigRattle({ ...state, hoursLeft: 0.2 }, 'verger')).toBeNull();
  expect(rigRattle({ ...state, where: 'garage' }, 'verger')).toBeNull();
  expect(rigRattle({ ...state, inventory: { ...state.inventory, wire: 0 } }, 'verger')).toBeNull();
  const rigged = rigRattle(state, 'verger')!;
  expect(rigged.hoursLeft).toBe(state.hoursLeft - 0.25);
  expect(rigged.inventory.wire).toBe(state.inventory.wire - 1);
  expect(rigRattle(rigged, 'verger')).toBeNull();
  const evening = startNight(rigged);
  if (!evening.ok) throw new Error('The night could not start');
  expect(rattleForNight(deserialize(serialize(evening.value))!)).toBe('verger');
  const tomorrow = { ...rigged, day: state.day + 1 };
  expect(rattleForNight(tomorrow)).toBeNull();
  expect(rigRattle(tomorrow, 'verger')).toBeNull();
});

it('warns on the first orchard entry after signal loss despite earlier orchard entries', () => {
  const state = { ...newGame(42), day: ORCHARD.night };
  const sim = new NightSim(state.day, state.yard, state.seed, outageFor(state), null, null, null, 'verger');
  const events: SimEvent[] = [];
  while (sim.outcome === 'ongoing' && sim.time < 120) {
    sim.step(1 / 60);
    events.push(...sim.drainEvents());
  }
  const loss = events.findIndex(event => event.type === 'camera_lost');
  const isEntry = (event: SimEvent) => event.type === 'spawn' && event.sector === 'verger';
  expect(events.slice(0, loss).some(isEntry)).toBe(true);
  const afterLoss = events.slice(loss + 1);
  expect(afterLoss.filter(isEntry).length).toBeGreaterThan(1);
  expect(events.filter(event => event.type === 'rattle')).toHaveLength(1);
  expect(afterLoss[afterLoss.findIndex(isEntry) - 1]).toEqual({ type: 'rattle', sector: 'verger' });
});

it('sounds once on the rigged hedge, even if a prowler flanks towards another door', () => {
  const state = newGame(42);
  const yard = { ...state.yard, barricades: {
    ...state.yard.barricades,
    arriere: { ...state.yard.barricades.arriere, hp: 1 },
  } };
  const sim = new NightSim(3, yard, state.seed, null, null, null, null, 'verger');
  const events: SimEvent[] = [];
  // The first wave's first packs, after the quiet at dusk.
  while (sim.time < NIGHT_LEAD_IN + 12 && sim.outcome === 'ongoing') {
    sim.step(1 / 60);
    events.push(...sim.drainEvents());
  }
  const spawns = events.filter(event => event.type === 'spawn');
  expect(spawns[0]?.sector).toBe('arriere');
  expect(spawns.filter(event => event.sector === 'verger').length).toBeGreaterThan(1);
  expect(events.filter(event => event.type === 'rattle')).toEqual([{ type: 'rattle', sector: 'verger' }]);
  expect(sim.rattleAt).not.toBeNull();
  expect(sim.enemies.some(enemy => enemy.type === 'dog' && enemy.target === 'arriere')).toBe(true);
});

it('keeps the tin tied to the wire before and after a strike in both yard views', () => {
  for (const struckAt of [null, 0]) {
    const tilt: number[] = [];
    for (const camera of ['portail', 'arriere'] as const) {
      const ctx = {
        save: vi.fn(), restore: vi.fn(), beginPath: vi.fn(), stroke: vi.fn(), drawImage: vi.fn(),
        scale: vi.fn(), translate: vi.fn<(x: number, y: number) => void>(), rotate: vi.fn<(a: number) => void>(),
        moveTo: vi.fn<(x: number, y: number) => void>(), lineTo: vi.fn(),
        quadraticCurveTo: vi.fn<(cx: number, cy: number, x: number, y: number) => void>(),
      };
      const view = cameraView(camera, { x: 40, y: 10, w: 640, h: 480 }, 1.22);
      drawRattle(ctx as unknown as CanvasRenderingContext2D, view, { sector: 'grange', struckAt }, .27);
      expect(ctx.drawImage.mock.calls.map(call => call[0])).toEqual(['rattle_stake', 'rattle_stake', 'rattle_tins']);
      const [, startY] = ctx.moveTo.mock.calls[0]!;
      const [, controlY, endX, endY] = ctx.quadraticCurveTo.mock.calls[0]!;
      const [tieX, tieY] = ctx.translate.mock.calls[1]!;
      const t = tieX / endX;
      expect(t).toBeGreaterThan(0);
      expect(t).toBeLessThan(1);
      expect(tieY).toBeCloseTo((1 - t) ** 2 * startY + 2 * (1 - t) * t * controlY + t ** 2 * endY);
      tilt.push(ctx.rotate.mock.calls[0]![0]);
    }
    expect(tilt[0]! + tilt[1]!).toBeCloseTo(0);
  }
});

it('drops the wire from its taut pose and settles to the same slack state with either motion preference', () => {
  const taut = rattleMotion(-1, false);
  expect(rattleMotion(0, false)).toEqual(taut);
  const pull = rattleMotion(.08, false);
  expect(pull.slack).toBeGreaterThan(0);
  expect(pull.width).toBeLessThan(1);
  expect(rattleMotion(1.3, false)).toEqual(rattleMotion(0, true));
  expect(rattleMotion(3, false)).toMatchObject({ slack: 6, angle: .22, width: 1 });
});
