import { describe, expect, it } from 'vitest';
import { CONCEAL_HOURS, HARDWARE_SPRING_BIN, LOCATIONS } from '../src/core/data/locations';
import { act, suggestPayment } from '../src/core/encounters';
import { GARAGE_WORKBENCH, VICE_ATTEMPT_DAY } from '../src/core/garage-vice';
import {
  arriveHome, concealableSpots, concealSpot, knownStash, leaveLocation, newCampaign,
  prepareSearch, searchSpot, takeSpringReceipt, travelTo, visitBudget,
} from '../src/core/game';
import { deserialize, serialize } from '../src/core/save';
import { LOCATION_IDS, type GameState, type LocationId, type Result } from '../src/core/types';
import { outingNotes, reachableNotes } from '../src/scenes/outing-notes';

function unwrap<T>(result: Result<T, unknown>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  return result.value;
}
const trip = (s: GameState, id: LocationId) => unwrap(travelTo(s, id)).state;
function home(state: GameState) {
  const road = unwrap(leaveLocation(state)).state;
  const clear = road.encounter?.kind === 'ambush'
    ? unwrap(act(road, { type: 'pay', payment: suggestPayment(road, road.encounter) })).state : road;
  return unwrap(arriveHome(clear)).state;
}
const leads = (s: GameState) => reachableNotes(s).filter(n => n.tag === 'stash');

describe('the ribbon on a hidden lot', () => {
  it('links every eligible shelf to one paid search and forgets it on collection', () => {
    for (const id of LOCATION_IDS) {
      const room = trip({ ...newCampaign(3), day: LOCATIONS[id].unlockDay }, id);
      const lots = concealableSpots(room);
      expect(lots.length).toBeGreaterThan(0);
      for (const i of lots) {
        const hidden = concealSpot(room, i);
        expect(hidden.hoursLeft).toBeCloseTo(room.hoursLeft - CONCEAL_HOURS);
        expect(knownStash(hidden,id)?.index).toBe(i);
        expect(leads(hidden)).toEqual([]);
        const away = deserialize(serialize(home(hidden)))!;
        const previous = serialize(away);
        expect(knownStash(away,id)).toEqual({ index:i, spot:LOCATIONS[id].spots[i], unwatched:false });
        expect(leads(away).map(n=>n.place)).toEqual([id]);
        const plan = visitBudget(away,LOCATIONS[id],1);
        expect(serialize(away)).toBe(previous);
        const back = trip(away,id);
        const paid = unwrap(prepareSearch(back,i));
        if (!LOCATIONS[id].spots[i]!.fatalMiss) expect(knownStash(paid.failure,id)?.index).toBe(i);
        const after = home(paid.success.state);
        expect(after.hoursLeft).toBeCloseTo(plan.hoursAfterReturn);
        expect(knownStash(after,id)).toBeNull();
        expect(leads(after)).toEqual([]);
      }
    }
  });

  it('does not predict the looting roll, and a torn ribbon never hides a second reserve', () => {
    const first = trip(newCampaign(1),'hardware');
    const others = LOCATIONS.hardware.spots.flatMap((s, i) => i !== HARDWARE_SPRING_BIN && Object.keys(s.loot).length ? [i] : []);
    const searched = others.reduce((s,i) => unwrap(searchSpot(s,i)).state, first);
    const hidden = home(concealSpot(searched,HARDWARE_SPRING_BIN));
    const safe = { ...hidden, day:2, rng:7 };
    const exposed = { ...safe, rng:9 };
    expect(knownStash(safe,'hardware')?.unwatched).toBe(true);
    expect(leads(safe)).toEqual(leads(exposed));
    expect(knownStash(trip(safe,'hardware'),'hardware')?.unwatched).toBe(false);
    const torn = trip(exposed,'hardware');
    expect(torn.springReceipt).toBe('left');
    expect(knownStash(torn,'hardware')).toBeNull();
    expect(leads(home(torn))).toEqual([]);
    const collected = takeSpringReceipt(torn);
    expect(collected.hoursLeft).toBe(torn.hoursLeft);
    expect(knownStash(collected,'hardware')).toBeNull();
    const room = { ...collected, locations:{ ...collected.locations,
      hardware:{ ...collected.locations.hardware, searched:[HARDWARE_SPRING_BIN] } } };
    const next = deserialize(serialize(home(concealSpot(room,0))))!;
    expect(next.locations.hardware.covered).toEqual([HARDWARE_SPRING_BIN,0]);
    expect(knownStash(next,'hardware')?.index).toBe(0);
    expect(leads(next)).toHaveLength(1);
  });

  it('keeps the neighbour on watch through their last day and respects the mower’s greeting', () => {
    const room = trip(newCampaign(2),'shed');
    const first = unwrap(searchSpot(room,0)).state;
    const saved = home(concealSpot(first,1));
    const today = { ...saved, day:2 };
    expect(knownStash(today,'shed')?.unwatched).toBe(false);
    expect(knownStash({ ...saved,day:3 },'shed')?.unwatched).toBe(true);
    expect(leads({ ...today,hoursLeft:1 })).toEqual([]);
    expect(leads({ ...today,hoursLeft:1.25 })).toHaveLength(1);
  });

  it('does not turn a free pickup into a promise that Hugo has time to search the cache', () => {
    const first = trip(newCampaign(3),'garage');
    const i = concealableSpots(first).find(i=>i !== GARAGE_WORKBENCH)!;
    const saved = home(concealSpot(first,i));
    const later = { ...saved, day:2, flags:{ ...saved.flags, [VICE_ATTEMPT_DAY]:1 },
      hoursLeft:LOCATIONS.garage.travelHours*2 };
    expect(visitBudget(later,LOCATIONS.garage)).toMatchObject({ pickup:'springs',paid:0 });
    expect(outingNotes(later).find(n=>n.tag==='stash')?.place).toBe('garage');
    expect(leads(later)).toEqual([]);
    expect(leads({ ...later,hoursLeft:later.hoursLeft+.5 })).toHaveLength(1);
  });
});
