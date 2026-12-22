import { afterEach, describe, expect, it, vi } from 'vitest';
import { ENEMIES } from '../src/core/data/enemies';
import { wagonPlan } from '../src/core/driveway';
import { newGame } from '../src/core/game';
import type { Enemy } from '../src/core/night';
import { build } from '../src/core/yard';
import { audio } from '../src/engine/audio';
import { BOARDING_VIEW, carDepartureShot, GRAVEL } from '../src/render/car-departure';
import { footstepSound, heroApproachShot } from '../src/render/hero-approach';
import { mobCycle } from '../src/render/mob-cycles';
import { ASTRIDE, GRIP, LET_GO, TOUCHDOWN } from '../src/render/rail-load';
import { DepartureAudio } from '../src/scenes/departure-audio';
import { NightTreads, yardSound } from '../src/scenes/yard-audio';

vi.mock('../src/engine/assets', () => ({ sprite: () => ({}) }));
afterEach(() => vi.restoreAllMocks());

function preparedYard() {
  let state = { ...newGame(94), day: 2, inventory: { wood: 50, scrap: 50, wire: 50, springs: 50, battery: 50 } };
  for (const [type, x, y] of [['fence',12,13], ['fence',12,14], ['fence',12,15], ['spikes',17,15], ['log',15,11], ['horn',18,12]] as const) {
    const placed = build(state, type, x, y, type === 'fence' ? 1 : undefined);
    if (!placed.ok) throw Error(String(placed.error));
    state = placed.value;
  }
  return state;
}

describe('the microphone follows the departure camera', () => {
  it.each([false, true])('plays each contact once at the drawn instant, injured=%s', injured => {
    const state = preparedYard(), { route, impacts } = wagonPlan(state);
    const approach = heroApproachShot(0, injured, 1, state.yard.devices)!;
    const shot = carDepartureShot(injured, route, true)!;
    const sound = new DepartureAudio(shot, approach, approach.duration,
      new Map(impacts.map(hit => [hit.before.id, hit])), state.yard, null);
    const play = vi.spyOn(audio, 'play');
    let time = 0;
    function advance(to: number) {
      play.mockClear();
      sound.advance(time, to);
      time = to;
      return play.mock.calls.map(([id]) => id);
    }
    const { at, duration, to } = approach.climbs[0]!;
    expect(advance(at)).toContain('moped_door');
    expect(advance(at + GRIP * duration)).toEqual(['hand']);
    expect(advance(at + ASTRIDE * duration)).toEqual(['effort_breath', 'rail_creak']);
    expect(advance(time)).toEqual([]);
    expect(advance(at + LET_GO * duration)).toEqual(['rail_creak']);
    expect(advance(at + TOUCHDOWN * duration)).toEqual([footstepSound(to)]);
    expect(play.mock.calls[0]![2]).toBeLessThan(1);
    const board = approach.duration, start = board + shot.rollAt;
    advance(board);
    expect(advance(board + shot.board.keys[5]!)).toEqual(['step_gravel','hand','wagon_spring']);
    expect(advance(board + shot.latchAt)).toEqual(['car_latch']);
    expect(advance(start + GRAVEL[route][0]!.at)).toContain('wagon_gravel');
    for (const hit of impacts) {
      expect(advance(start + hit.at)).toContain(hit.after.broken ? 'broken' : 'horn');
      expect(advance(start + hit.at + .06)).toContain('wagon_spring');
    }
    const stop = vi.spyOn(audio, 'fadeOut');
    sound.stop();
    expect(stop).toHaveBeenCalledWith('wagon_spring', .07);
    expect(advance(board + shot.duration)).toEqual([]);
  });

  it('joins a short repeat after the handle, latch and gravel without replaying them', () => {
    const shot = carDepartureShot(false, 'forward')!;
    const sound = new DepartureAudio(shot, null, 2.2 - shot.duration, new Map(), newGame(42).yard, null);
    const play = vi.spyOn(audio, 'play');
    sound.advance(0, 2.3);
    expect(play.mock.calls.map(([id]) => id)).toEqual(['hedge_leaves']);
  });

  it('mirrors positions with the camera, damps remote sound and hides bearings in snow', () => {
    const play = vi.spyOn(audio, 'play');
    const source = { x: BOARDING_VIEW.cx + 2, y: BOARDING_VIEW.cy };
    yardSound(BOARDING_VIEW, source, 'door');
    yardSound({ ...BOARDING_VIEW, rot: 1 }, source, 'door');
    yardSound(BOARDING_VIEW, source, 'door', 1, 1, 'remote');
    yardSound(BOARDING_VIEW, source, 'door', 1, 1, 'lost');
    const fields = play.mock.calls.map(c => c[4]!);
    expect(fields[0]!.pan).toBeGreaterThan(0);
    expect(fields[0]!.pan).toBeCloseTo(-fields[1]!.pan);
    expect(fields[2]!.lowpass).toBeDefined();
    expect(play.mock.calls[2]![1]).toBeLessThan(play.mock.calls[0]![1]!);
    expect(fields[3]!.pan).toBe(0);
  });
});

describe('the live yard microphone', () => {
  it.each(['shambler','brute','runner','dog','deer','boar'] as const)('hears the painted %s at the door, only while walking', type => {
    const treads = new NightTreads();
    const enemy = { id: 7, alive: true, x: 10.5, y: 15.5, type, def: ENEMIES[type], action: 'walk' } as Enemy;
    let contacts = 0;
    for (let i = 0; i <= 60; i++) {
      enemy.travel = i / 60 * mobCycle(type)!.stride;
      if (treads.sample([enemy], 'portail')) contacts++;
      expect(treads.sample([enemy], 'portail')).toBeUndefined();
    }
    expect(contacts).toBe(['dog','deer','boar'].includes(type) ? 1 : 2);
    expect(treads.sample([enemy], 'grange')).toBeUndefined();
    expect(treads.sample([enemy], 'portail')).toBeUndefined();
    enemy.nettedFor = 1;
    enemy.travel += .4;
    expect(treads.sample([enemy], 'portail')).toBeUndefined();
  });
});
