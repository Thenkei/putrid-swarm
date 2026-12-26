import { describe, expect, it } from 'vitest';
import { scuffedBy, wagonPlan } from '../src/core/driveway';
import { NO_STOCK } from '../src/core/encounters';
import { markEpic } from '../src/core/epics';
import type { Move } from '../src/core/escape';
import { arriveHome, leaveLocation, newGame, startNextDay, startNight, travelTo } from '../src/core/game';
import { outboundStop, turnBack } from '../src/core/outbound';
import { deserialize, serialize } from '../src/core/save';
import type { GameState, Result } from '../src/core/types';
import { wagonCondition } from '../src/core/wagon-condition';
import { build } from '../src/core/yard';

function unwrap<T, E>(result: Result<T, E>): T {
  if (!result.ok) throw Error(JSON.stringify(result.error));
  return result.value;
}

const resume = (state: GameState) => deserialize(serialize(state))!;
const home = newGame(94);
const clean = { mud: 0, scratches: 0, wet: 0, load: 0 };

describe('the wagon over the week', () => {
  it('only adds mud on committed departures, keeping it through parking, dusk and dawn', () => {
    expect(travelTo(home, 'grocery').ok).toBe(false);
    expect(wagonCondition(home)).toEqual(clean);
    const away = unwrap(travelTo(home, 'shed')).state;
    const first = wagonCondition(away);
    expect(first.mud).toBeGreaterThan(0);
    expect(first.scratches).toBe(0);
    const road = unwrap(leaveLocation(away)).state;
    const parked = unwrap(arriveHome(resume(road))).state;
    expect(wagonCondition(parked)).toEqual(first);
    const dusk = unwrap(startNight(parked));
    expect(wagonCondition(resume(dusk))).toEqual(first);
    const next = startNextDay({ ...dusk, phase: 'morning' });
    expect(next.day).toBe(2);
    expect(wagonCondition(next)).toEqual(first);
    expect(wagonCondition(unwrap(travelTo(next, 'shed')).state).mud).toBeGreaterThan(first.mud);
  });

  it('records an impact once across an outbound pause, a reload and either choice', () => {
    const yard = { ...unwrap(build(home, 'log', 17, 11)), day: 2 };
    const paused = resume(outboundStop(yard, 'hardware', new Map())!);
    const marked = wagonCondition(paused);
    expect(marked.scratches).toBeGreaterThan(0);
    expect(paused.rng).toBe(yard.rng);
    expect(paused.hoursLeft).toBe(yard.hoursLeft);
    expect(paused.yard.devices.at(-1)?.broken).toBe(true);
    const back = turnBack(paused).state;
    expect(wagonCondition(resume(back))).toEqual(marked);
    const direct = unwrap(travelTo(yard, 'hardware')).state;
    const onward = unwrap(travelTo(paused, 'hardware')).state;
    expect(onward).toEqual(direct);
    expect(wagonCondition(onward)).toEqual(marked);
    const again = unwrap(travelTo(back, 'hardware')).state;
    expect(wagonCondition(again).scratches).toBe(marked.scratches);
    expect(wagonCondition(again).mud).toBeGreaterThan(marked.mud);
    expect(wagonCondition(yard)).toEqual(clean);
  });

  it('distinguishes a safe exit, flat spikes, a pushed horn and a crushed log', () => {
    const drive = (state: GameState) => wagonCondition(unwrap(travelTo(state, 'shed')).state).scratches;
    expect(drive(unwrap(build(home, 'log', 15, 11)))).toBe(0);
    expect(drive(unwrap(build(home, 'spikes', 19, 11)))).toBe(0);
    const pushed = drive(unwrap(build(home, 'horn', 18, 12)));
    expect(pushed).toBeGreaterThan(0);
    const blocked = unwrap(build(home, 'log', 17, 11));
    expect(drive(blocked)).toBeGreaterThan(pushed);
    expect(drive({ ...blocked, wagon: { mud: 1, scratches: .95 } })).toBe(1);
  });

  it('uses the exact visible contacts on alternating departures and a legacy return', () => {
    const clear = { ...home, locations: { ...home.locations, shed: { ...home.locations.shed, visits: 1 } } };
    const blocked = unwrap(build(unwrap(build(clear, 'log', 17, 11)), 'horn', 18, 12));
    for (const state of [home, clear, blocked]) {
      const { impacts } = wagonPlan(state);
      const painted = impacts.reduce(scuffedBy, wagonCondition(state).scratches);
      const trip = unwrap(travelTo(state, 'shed')).state;
      expect(wagonCondition(trip).scratches).toBe(painted);
    }
    const road = unwrap(leaveLocation(unwrap(travelTo(clear, 'shed')).state)).state;
    const legacy = { ...road, yard: blocked.yard };
    const parked = unwrap(arriveHome(legacy)).state;
    expect(wagonCondition(parked).mud).toBe(wagonCondition(road).mud);
    expect(wagonCondition(parked).scratches).toBeGreaterThan(0);
  });

  it('weighs the remaining boot, loose shells and what fits beside the moped until unloading', () => {
    const road = unwrap(leaveLocation(unwrap(travelTo(home, 'shed')).state)).state;
    const cargo = (wood: number, shells = 0): GameState => ({
      ...road, outing: { ...road.outing!, trunk: { ...NO_STOCK, wood }, parted: { ...NO_STOCK, scrap: 10 }, shells },
    });
    expect(wagonCondition(cargo(0)).load).toBe(0);
    expect(wagonCondition(cargo(0, 3)).load).toBeGreaterThan(0);
    expect(wagonCondition(cargo(4)).load).toBeLessThan(wagonCondition(cargo(8)).load);
    expect(wagonCondition(cargo(80)).load).toBe(1);
    const moped = resume(markEpic(cargo(9), 'loaded'));
    expect(wagonCondition(moped).load).toBeCloseTo(.5 + wagonCondition(cargo(4)).load);
    const arrived = unwrap(arriveHome(moped));
    expect(arrived.brought.wood).toBe(4);
    expect(wagonCondition(arrived.state).load).toBe(0);
  });

  it('derives dirt from old visit counts and discards malformed wear without losing the run', () => {
    const { wagon, ...legacy } = unwrap(travelTo(home, 'shed')).state;
    expect(wagonCondition(resume(legacy)).mud).toBeCloseTo(wagon!.mud);
    for (const bad of [null, 1, { mud: 0 }, { mud: -1, scratches: 0 }, { mud: .3, scratches: 3 }]) {
      expect(deserialize(JSON.stringify({ ...legacy, wagon: bad }))).toEqual(legacy);
    }
    const extra = { ...wagon!, wet: 1, load: 1 };
    expect(deserialize(JSON.stringify({ ...legacy, wagon: extra }))?.wagon).toEqual(wagon);
  });
});

describe('the last crossing', () => {
  const saturday = { ...home, day: 7, hoursLeft: 9, wagon: { mud: .7, scratches: .4 } };
  const escape = (log: readonly Move[]): GameState =>
    resume({ ...saturday, phase: 'escape', escape: log, flags: { 'epic.neighbor': 1 } });

  it.each([
    ['cut', ['pack', 'leonie', 'cutters', 'tracks', 'fill', 'vouch', 'rail']],
    ['guide', ['goodbye', 'load', 'leonie', 'can', 'tracks', 'rescue', 'rush', 'vouch', 'rail']],
  ] as const)('washes mud without repairing the body on %s and rewinds without residue', (move, log) => {
    const bank = wagonCondition(escape(log));
    expect(bank.mud).toBe(saturday.wagon.mud);
    const crossed = escape([...log, move]);
    const wet = wagonCondition(crossed);
    expect(wet).toMatchObject({ wet: 1, scratches: bank.scratches, load: bank.load });
    expect(wet.mud).toBeGreaterThan(0);
    expect(wet.mud).toBeLessThan(bank.mud);
    expect(wagonCondition(resume(crossed))).toEqual(wet);
    expect(wagonCondition(crossed, 5).wet).toBeLessThan(wet.wet);
    expect(wagonCondition(crossed, 5).wet).toBeGreaterThan(0);
    expect(wagonCondition(crossed, 60).wet).toBe(0);
    expect(wagonCondition(escape(crossed.escape!.slice(0, -1)))).toEqual(bank);
  });

  it('keeps the ferry dry, follows the passenger and lets tyres dry overnight', () => {
    const ferry = ['pack', 'leonie', 'can', 'tracks', 'rush', 'vouch', 'rail'] as const;
    const bank = wagonCondition(escape(ferry));
    expect(bank.mud).toBe(saturday.wagon.mud);
    expect(bank.load).toBeGreaterThan(0);
    expect(bank.wet).toBe(0);
    expect(wagonCondition(escape([...ferry, 'cross']))).toEqual(bank);
    expect(wagonCondition(escape(['pack', 'leonie', 'can', 'tracks', 'rush', 'drop'])).load).toBeLessThan(bank.load);
    const ford = ['goodbye', 'load', 'leonie', 'can', 'tracks', 'rescue', 'rush', 'vouch', 'rail', 'guide'] as const;
    const dawn = escape([...ford, 'silence']);
    expect(wagonCondition(dawn)).toEqual({ ...wagonCondition(escape(ford)), wet: 0 });
  });
});
