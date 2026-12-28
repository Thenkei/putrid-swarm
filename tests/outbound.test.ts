import { describe, expect, it } from 'vitest';
import { chooseCrossing, crossingBudget } from '../src/core/crossing';
import { newCampaign, travelTo } from '../src/core/game';
import { departureTarget, outboundStop, turnBack } from '../src/core/outbound';
import { hearTip, passBy } from '../src/core/roadside';
import { deserialize, serialize } from '../src/core/save';
import type { GameState, LocationId } from '../src/core/types';
import { build } from '../src/core/yard';

const resume = (state: GameState) => deserialize(serialize(state))!;
const map = new Map<LocationId, number>([['hardware', 1], ['garage', 0]]);
function yard(day: number) {
  const built = build(newCampaign(11), 'log', 17, 11);
  if (!built.ok) throw Error(built.error.code);
  return { ...built.value, day, hoursLeft: 3 };
}

describe('saving a decision on the way out', () => {
  it('records a collision without spending time, rolling a visit or replacing the map on a U-turn', () => {
    const home = yard(2);
    const stop = resume(outboundStop(home, 'hardware', map)!);
    expect(stop.outbound?.stop).toBe('mail');
    expect(home.yard.devices.at(-1)?.broken).toBe(false);
    expect(stop.yard.devices.at(-1)?.broken).toBe(true);
    expect(stop.hoursLeft).toBe(home.hoursLeft);
    expect(stop.rng).toBe(home.rng);
    expect(stop.locations).toEqual(home.locations);
    expect(stop.outing).toBeNull();

    const passed = passBy(stop, 'mail');
    const herd = resume(outboundStop(passed, 'hardware', map)!);
    expect(herd.outbound?.stop).toBe('herd');
    const { state, draft } = turnBack(herd);
    expect(draft).toEqual({ selected: 'hardware', searches: map });
    expect(state).not.toHaveProperty('outbound');
    expect(state.flags['fm:passed:mail']).toBe(2);
    expect(state.flags['road:crossing']).toBeUndefined();
    expect(state.yard).toEqual(stop.yard);
    expect(state.hoursLeft).toBe(3);
  });

  it.each(['window','stop'] as const)('resumes the camper answer (%s) with the same invitation and single visit', reply => {
    const stop = outboundStop(yard(4), 'hardware', map)!;
    const heard = hearTip(stop, 'camper');
    const saved = { ...heard, outbound: { ...stop.outbound, reply, parked: { metres: 91.25, seconds: 9 } } };
    const again = resume(resume(saved));
    expect(again.outbound).toEqual(saved.outbound);
    expect(again.people.camper?.met).toBe(1);
    const target = departureTarget(again, 'hardware', again.outbound?.searches.hardware);
    const trip = travelTo(again, 'garage', target);
    if (!trip.ok) throw Error(trip.error.code);
    const arrived = resume(trip.value.state);
    expect(arrived.outbound).toBeUndefined();
    expect(arrived.yard).toEqual(stop.yard);
    expect(arrived.outing?.yardMinutes).toBe(60);
    expect(arrived.outing?.shutter).toBeDefined();
    expect(arrived.locations.garage.visits).toBe(1);
    expect(arrived.hoursLeft).toBe(2.5);
  });

  it('remembers a zero-search deadline when a tip changes the road and the herd cuts it', () => {
    const stop = outboundStop(yard(2), 'garage', map)!;
    const heard = hearTip(stop, 'mail');
    const herd = resume({ ...heard, outbound: { ...stop.outbound, stop: 'herd', destination: 'grocery' } });
    const { selected, searches, destination } = herd.outbound!;
    const target = departureTarget(herd, selected, searches[selected]);
    expect(target).toBe(120);
    expect(crossingBudget(herd, destination, 'wait', target)).toEqual({ late: true, searches: 0, earliest: 1 });
    const direct = chooseCrossing(herd, destination, 'wait', target)!.state;
    expect(direct.outbound).toBeUndefined();
    expect(direct.outing?.yardMinutes).toBe(target);
    expect(direct.hoursLeft).toBe(1.75);
    expect(direct.locations.grocery.visits).toBe(1);
    expect(direct.locations.garage.visits).toBe(0);
    expect(turnBack(herd).draft).toEqual({ selected: 'garage', searches: map });
  });

  it('keeps old saves, untimed trips and invalid stops out of the wrong scene', () => {
    const home = yard(2);
    expect(resume(home).outbound).toBeUndefined();
    expect(outboundStop(yard(1), 'hardware', map)).toBeNull();
    const stop = outboundStop(home, 'garage', new Map())!;
    expect(departureTarget(stop, 'garage', stop.outbound.searches.garage)).toBeUndefined();
    for (const bad of [null, 1, { stop:'bad' }, { selected:'police', destination:'police' },
      { stop:'camper' }, { reply:'stop' }, { destination:'grocery' }, { stop:'herd' }]) {
      const outbound = typeof bad === 'object' && bad ? { ...stop.outbound, ...bad } : bad;
      const restored = deserialize(JSON.stringify({ ...stop, outbound }))!;
      expect(restored.outbound).toBeUndefined();
      expect(restored.yard).toEqual(stop.yard);
    }
    const saved = { ...stop.outbound, parked: { metres: -1 }, searches: { garage: 0, hardware: 1000, shed: -3, fake: 1 } };
    const restored = deserialize(JSON.stringify({ ...stop, outbound: saved }))!;
    expect(restored.outbound).toEqual({ ...stop.outbound, searches: { garage: 0 } });
  });
});
