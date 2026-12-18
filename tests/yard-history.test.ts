import { describe, expect, it } from 'vitest';
import { drivewayChoices, drivewayObstacles } from '../src/core/clear-driveway';
import { newCampaign } from '../src/core/game';
import { repairPlan } from '../src/core/repairs';
import { deserialize, serialize } from '../src/core/save';
import type { GameState, Result } from '../src/core/types';
import { answerIncident } from '../src/core/week';
import { build, dismantle, reinforceBarricade, repairAll, repairDevice, repairHouse, turnDevice } from '../src/core/yard';
import { YardHistory } from '../src/core/yard-history';

function unwrap<T, E>(result: Result<T, E>): T {
  if (!result.ok) throw Error(JSON.stringify(result.error));
  return result.value;
}

const base = newCampaign(11);
const home: GameState = {
  ...base, day: 2, inventory: { wood: 12, wire: 6, scrap: 10, springs: 5, battery: 2 },
  yard: { ...base.yard, houseHp: 43, nextDeviceId: 3, devices: [
    { type: 'spikes', id: 1, facing: 1, x: 7, y: 16, builtDay: 1, hp: 30, broken: false },
    { type: 'log', id: 2, facing: 0, x: 6, y: 16, hp: 0, broken: true },
  ] },
};

describe('revising work during a visit to the yard', () => {
  it('reverses an old trap’s salvage before refunding the repair, to the last minute, with no free material', () => {
    const history = new YardHistory();
    const start = { ...home, hoursLeft: .25 };
    const repaired = unwrap(repairDevice(start, 1));
    expect(repaired.hoursLeft).toBe(0);
    history.record(start, repaired, { kind: 'repair', target: 'spikes' });
    const removed = unwrap(dismantle(repaired, 1));
    history.record(repaired, removed, { kind: 'dismantle', type: 'spikes' });
    let state = removed;
    for (let i = 0; i < 3; i++) {
      for (const before of [repaired, start]) {
        state = history.take(state, 'undo')!.state;
        expect(state).toEqual(before);
      }
      expect(history.take(state, 'undo')).toBeUndefined();
      for (const after of [repaired, removed]) {
        state = history.take(state, 'redo')!.state;
        expect(state).toEqual(after);
      }
      expect(history.take(state, 'redo')).toBeUndefined();
    }
  });

  it('groups a partly paid fence stroke, including alignment, without swallowing the previous post', () => {
    const history = new YardHistory();
    const start = { ...home, inventory: { ...home.inventory, wood: 4 } };
    const post = unwrap(build(start, 'fence', 2, 16));
    const work = { kind: 'build', type: 'fence' } as const;
    history.record(start, post, work, start);
    let next = post;
    for (const x of [3, 4, 5]) {
      const after = unwrap(build(next, 'fence', x, 16));
      const aligned = x === 4 ? unwrap(turnDevice(after, 4, 1)) : after;
      history.record(next, aligned, work, post);
      next = aligned;
    }
    expect(build(next, 'fence', 8, 16).ok).toBe(false);
    const previous = history.take(next, 'undo')!.state;
    expect(previous).toEqual(post);
    const all = history.take(previous, 'undo')!.state;
    expect(all).toEqual(start);
    expect(history.take(history.take(all, 'redo')!.state, 'redo')!.state).toEqual(next);
  });

  it('reverses a survey and an upgrade separately, preserving clues, RNG and the current journal', () => {
    const history = new YardHistory();
    const survey = unwrap(repairPlan(home, ['house', 2, 'house']));
    history.record(home, survey, { kind: 'repair', target: 3 });
    const gate = unwrap(reinforceBarricade(survey, 'portail'));
    history.record(survey, gate, { kind: 'upgrade', target: 'portail' });
    const discoveries = { flags: { ...home.flags, found: 1 }, rng: home.rng + 1, journal: [] };
    const back = history.take({ ...gate, ...discoveries }, 'undo')!.state;
    expect(back).toEqual({ ...survey, ...discoveries });
    const original = history.take(back, 'undo')!.state;
    expect(original).toEqual({ ...home, ...discoveries });
    const other = unwrap(repairAll(original)).state;
    history.record(original, other, { kind: 'repair', target: 1 });
    expect(history.peek(other, 'redo')).toBeUndefined();
    expect(history.take(other, 'undo')!.state).toEqual(original);
  });

  it('keeps the previous hotkey, damage and budget when a paid driveway move is taken back', () => {
    const history = new YardHistory();
    const front = unwrap(build(home, 'spikes', 17, 15));
    const start = { ...unwrap(build(front, 'log', 15, 11)), day: 3 };
    const obstacle = drivewayObstacles(start).find(o => o.device.x === 15)!;
    const move = drivewayChoices(start, obstacle).choices[0]!;
    expect(move.target!.id).toBe(start.yard.nextDeviceId);
    history.record(start, move.state, { kind: 'move', type: 'log' });
    const back = history.take(move.state, 'undo')!.state;
    expect(back).toEqual(start);
    expect(history.take(back, 'redo')!.state).toEqual(move.state);
  });

  it('cannot restore a stale stock or time after a decision, a change of yard, or a departure', () => {
    const paid = unwrap(repairHouse(home));
    const parcel = answerIncident(paid, 'parcel', 'keep')!;
    expect(parcel.inventory.battery).toBe(paid.inventory.battery + 1);
    for (const changed of [parcel, { ...paid, hoursLeft: 0 }, { ...paid, yard: { ...paid.yard } },
      { ...paid, day: 3 }, { ...paid, seed: 1 }, { ...paid, phase: 'night' as const }, { ...paid, where: 'road' as const }]) {
      const history = new YardHistory();
      history.record(home, paid, { kind: 'repair', target: 'house' });
      expect(history.peek(changed, 'undo')).toBeUndefined();
      expect(history.take(paid, 'undo')).toBeUndefined();
    }
    const history = new YardHistory();
    history.record(home, paid, { kind: 'repair', target: 'house' });
    const undone = history.take(paid, 'undo')!.state;
    expect(history.take({ ...undone, hoursLeft: .25 }, 'redo')).toBeUndefined();
  });

  it('takes back a fresh build after reload, then redoes it without changing its id or orientation', () => {
    const history = new YardHistory();
    const loaded = deserialize(serialize(unwrap(build(home, 'net', 8, 16, 1))))!;
    const back = history.take(loaded, 'undo')!.state;
    expect(back.yard.devices).toEqual(home.yard.devices);
    expect(back.hoursLeft).toBe(home.hoursLeft);
    expect(back.inventory).toEqual(home.inventory);
    expect(history.take(back, 'undo')).toBeUndefined();
    expect(history.take(back, 'redo')!.state).toEqual(loaded);
  });
});
