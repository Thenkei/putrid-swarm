import { describe, expect, it } from 'vitest';
import { drivewayChoices, drivewayObstacles } from '../src/core/clear-driveway';
import { newCampaign } from '../src/core/game';
import { repairPlan } from '../src/core/repairs';
import { deserialize, serialize } from '../src/core/save';
import type { GameState, Result } from '../src/core/types';
import { answerIncident } from '../src/core/week';
import { build, dismantle, reinforceBarricade, repairAll, repairDevice, repairHouse } from '../src/core/yard';
import { FencePlan } from '../src/core/fence-plan';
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

  it('quotes a partial fence and records the affordable posts together, apart from the previous job', () => {
    const history = new YardHistory();
    const start = { ...home, inventory: { ...home.inventory, wood: 4 } };
    const post = unwrap(build(start, 'fence', 2, 16));
    const work = { kind: 'build', type: 'fence' } as const;
    history.record(start, post, work);
    const plan = new FencePlan(post, 3);
    plan.paint({ x: 3, y: 16 });
    expect(plan.posts[0]?.facing).toBe(3);
    for (const x of [4, 5, 6, 8, 9]) plan.paint({ x, y: 16 }, 0);
    expect(plan.posts.map(p => [p.x, p.facing])).toEqual([[3, 0], [4, 0], [5, 0]]);
    // The broken log, then the first unaffordable post. The pointer carried on to 9.
    expect(plan.gaps).toEqual([{ x: 6, y: 16 }, { x: 8, y: 16 }]);
    expect(plan.problem?.code).toBe('cannot_afford');
    expect(plan.stopped).toBe(true);
    expect(post.inventory.wood).toBe(3);
    expect(post.yard.devices).toHaveLength(3);
    const next = plan.finish(post)!;
    expect(next.inventory.wood).toBe(0);
    history.record(post, next, work);
    const previous = history.take(next, 'undo')!.state;
    expect(previous).toEqual(post);
    const all = history.take(previous, 'undo')!.state;
    expect(all).toEqual(start);
    expect(history.take(history.take(all, 'redo')!.state, 'redo')!.state).toEqual(next);
  });

  it('marks each obstacle once and charges only for the open tiles on either side', () => {
    const plan = new FencePlan(home, 0);
    for (const x of [5, 6, 7, 6, 7, 8, 8]) plan.paint({ x, y: 16 }, 0);
    expect(plan.gaps).toEqual([{ x: 6, y: 16 }, { x: 7, y: 16 }]);
    expect(plan.problem).toBeNull();
    expect(plan.stopped).toBe(false);
    expect(plan.posts.map(p => p.x)).toEqual([5, 8]);
    expect(plan.finish(home)).toEqual(unwrap(build(unwrap(build(home, 'fence', 5, 16)), 'fence', 8, 16)));
  });

  it('stops at the last open path and skips occupied tiles and repeated samples', () => {
    let state: GameState = { ...home, inventory: { ...home.inventory, wood: 50 } };
    for (let x = 7; x <= 14; x++) for (let y = 7; y <= 14; y++) {
      if (x !== 7 && x !== 14 && y !== 7 && y !== 14) continue;
      if (x === 14 && y === 12) continue;
      const next = build(state, 'fence', x, y);
      if (next.ok) state = next.value;
    }
    const plan = new FencePlan(state, 1);
    plan.paint({ x: 7, y: 16 });
    expect(plan.problem?.code).toBe('occupied');
    plan.paint({ x: 14, y: 16 });
    expect(plan.turnSingle(3)).toBe(true);
    plan.paint({ x: 14, y: 16 }, 1);
    plan.paint({ x: 14, y: 12 }, 1);
    plan.paint({ x: 14, y: 11 }, 1);
    expect(plan.problem?.code).toBe('seals_routes');
    expect(plan.stopped).toBe(true);
    expect(plan.finish(state)).toEqual(unwrap(build(state, 'fence', 14, 16, 3)));
  });

  it('keeps new clues but discards a stale row if the yard, stock or daylight changed', () => {
    const plan = new FencePlan(home, 1);
    plan.paint({ x: 6, y: 16 });
    expect(plan.finish(home)).toBeNull();
    plan.paint({ x: 5, y: 16 });
    expect(plan.finish({ ...home, flags: { found: 1 } })?.flags).toEqual({ found: 1 });
    expect(plan.finish({ ...home, hoursLeft: home.hoursLeft - 1 })).toBeNull();
    expect(plan.finish(unwrap(repairHouse(home)))).toBeNull();
    expect(plan.finish({ ...home, inventory: { ...home.inventory, wood: 0 } })).toBeNull();
  });

  it('keeps the first orientation if dusk prevents the next post, even when work is interrupted', () => {
    const day = { ...home, hoursLeft: 0.1 };
    const plan = new FencePlan(day, 2);
    plan.paint({ x: 4, y: 16 });
    plan.paint({ x: 5, y: 16 }, 0);
    expect(plan.problem?.code).toBe('no_time');
    expect(plan.finish(day)).toEqual(unwrap(build(day, 'fence', 4, 16, 2)));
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
