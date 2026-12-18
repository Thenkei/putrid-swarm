import { describe, expect, it } from 'vitest';
import { drivewayChoices, drivewayObstacles } from '../src/core/clear-driveway';
import { DEVICES } from '../src/core/data/devices';
import { wagonPlan } from '../src/core/driveway';
import { newCampaign, travelTo } from '../src/core/game';
import { deserialize, serialize } from '../src/core/save';
import type { DeviceTypeId, GameState, Result } from '../src/core/types';
import { build, dismantle, lastFresh } from '../src/core/yard';
import { yardForecast } from '../src/core/yard-forecast';
import { drivewayDevices } from '../src/render/driveway-devices';

function result<T, E>(r: Result<T, E>) {
  if (!r.ok) throw Error(JSON.stringify(r.error));
  return r.value;
}

function place(state: GameState, type: DeviceTypeId, x: number, y: number) {
  return result(build(state, type, x, y, 1));
}

const home = { ...newCampaign(51), inventory: { wood: 30, scrap: 30, springs: 30, wire: 30, battery: 30 } };
const front = place(home, 'spikes', 17, 15);
const log = place(front, 'log', 15, 11);
const both = place(log, 'horn', 18, 12);

describe('clearing the wagon exit', () => {
  it('leaves a safe front exit alone and can protect two devices by moving one flat trap', () => {
    expect(drivewayObstacles(place(home, 'log', 16, 11))).toEqual([]);
    const unchanged = structuredClone(both);
    const obstacles = drivewayObstacles(both);
    expect(obstacles.map(o => o.reason)).toEqual(['front', 'break', 'push']);
    const { choices } = drivewayChoices(both, obstacles[0]!);
    const move = choices[0]!;
    expect(move.plan).toMatchObject({ route: 'forward', impacts: [] });
    expect(move.target).toMatchObject({ id: obstacles[0]!.device.id, type: 'spikes', facing: 1 });
    expect(move.state.yard.nextDeviceId).toBe(both.yard.nextDeviceId);
    expect(lastFresh(move.state)).toEqual(lastFresh(both));
    expect(move.state.hoursLeft).toBe(both.hoursLeft);
    expect(move.state.inventory).toEqual(both.inventory);
    expect(move.state.yard.devices.slice(-2)).toEqual(both.yard.devices.slice(-2));
    expect(result(travelTo(move.state, 'garage')).state.yard).toEqual(move.state.yard);
    expect(choices.at(-1)!.state).toEqual(result(dismantle(both, obstacles[0]!.device.id)));
    expect(both).toEqual(unchanged);
  });

  it.each(['spikes','fence','log','net','barrier','horn','floodlight'] as const)(
    'offers legal, safe, persistent locations for %s with the predicted defense counts', type => {
      const state = type === 'spikes' ? log : place(front, type, 15, 11);
      const obstacle = drivewayObstacles(state).find(o => o.device.type === type)!;
      const { choices } = drivewayChoices(state, obstacle);
      expect(choices.some(c => c.target)).toBe(true);
      for (const choice of choices) {
        const { target, plan, cover } = choice;
        expect(plan.impacts).toEqual([]);
        expect(cover).toEqual(yardForecast(choice.state.yard.devices).cover);
        expect(deserialize(serialize(choice.state))?.yard).toEqual(choice.state.yard);
        const away = result(travelTo(choice.state, 'garage')).state;
        expect(away.yard).toEqual(choice.state.yard);
        if (!target) continue;
        const rebuilt = result(build(obstacle.removed, type, target.x, target.y, target.facing));
        expect(target).toMatchObject({ type, facing: 1, hp: DEVICES[type].maxHp });
        expect(away.yard.devices).toContainEqual(target);
        expect(choice.state.inventory).toEqual(rebuilt.inventory);
        expect(choice.state.hoursLeft).toBeCloseTo(rebuilt.hoursLeft);
      }
    });

  it('pays exactly the salvage and rebuild cost for an older device and never restores its old hotkey', () => {
    const day = { ...log, day: 2 };
    const obstacle = drivewayObstacles(day).find(o => o.device.type === 'log')!;
    const { choices } = drivewayChoices(day, obstacle);
    const { state, target } = choices[0]!;
    expect(target).toMatchObject({ id: day.yard.nextDeviceId, builtDay: 2, facing: 1 });
    expect(state).toEqual(result(build(result(dismantle(day, obstacle.device.id)), 'log', target!.x, target!.y, 1)));
    expect(state.hoursLeft).toBe(day.hoursLeft - DEVICES.log.buildHours);
    expect(state.inventory.wood).toBeLessThan(day.inventory.wood);
  });

  it('still offers salvage when the player cannot afford to rebuild', () => {
    for (const [state, reason] of [
      [{ ...log, day: 2, hoursLeft: .25 }, 'no_time'],
      [{ ...log, day: 2, inventory: { ...log.inventory, wood: 0 } }, 'cannot_afford'],
    ] as const) {
      const obstacle = drivewayObstacles(state).find(o => o.device.type === 'log')!;
      const { choices, short } = drivewayChoices(state, obstacle);
      expect(short).toBe(reason);
      expect(choices.map(c => c.target)).toEqual([null]);
      expect(choices[0]!.state).toEqual(obstacle.removed);
    }
  });

  it('can free a trapped horn without pinning a different one', () => {
    let blocked = place(front, 'horn', 18, 12);
    for (const x of [17, 18, 19]) blocked = place(blocked, 'spikes', x, 13);
    const obstacles = drivewayObstacles(blocked);
    expect(obstacles.some(o => o.reason === 'shoulder')).toBe(true);
    for (const item of obstacles.filter(o => o.reason === 'shoulder')) {
      for (const choice of drivewayChoices(blocked, item).choices) {
        expect(choice.plan.impacts).toHaveLength(1);
        expect(choice.plan.impacts[0]!.after).toMatchObject({ type: 'horn', broken: false });
        expect(result(travelTo(choice.state, 'garage')).state.yard.devices).toContainEqual(choice.plan.impacts[0]!.after);
      }
    }
  });

  it('scrubs across the same break and shove in either direction without touching the yard', () => {
    const { impacts } = wagonPlan(both);
    const byId = new Map(impacts.map(hit => [hit.before.id, hit]));
    const [crush, shove] = impacts;
    function frame(t: number) {
      return drivewayDevices(both.yard, byId, t, []).slice(-2);
    }
    const start = frame(0);
    expect(frame(crush!.at - .001)).toEqual(start);
    expect(frame(crush!.at)[0]?.state).toBe('broken');
    expect(frame(shove!.at + .16)[1]?.y).toBeCloseTo(12.75);
    expect(frame(shove!.at + .4)[1]?.y).toBe(13);
    expect(frame(0)).toEqual(start);
    expect(both.yard.devices.at(-2)?.broken).toBe(false);
    expect(both.yard.devices.at(-1)?.y).toBe(12);
  });
});
