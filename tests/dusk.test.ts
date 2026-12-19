import { describe, expect, it } from 'vitest';
import { freeTape, settleTape } from '../src/core/tape';
import { setLamp, strayLamp } from '../src/core/lamp';
import { markEpic } from '../src/core/epics';
import { deserialize, serialize } from '../src/core/save';
import { kitchenWork, reserveStove, rig, RIG_STEPS, stray } from '../src/core/stove';
import { LOCATIONS } from '../src/core/data/locations';
import { duskChoices, expectedSectors } from '../src/core/dusk';
import { NO_STOCK } from '../src/core/encounters';
import { newGame, newCampaign } from '../src/core/game';
import { noteFailingCamera } from '../src/core/orchard';
import { pokeTins, rigRattle } from '../src/core/rattle';
import { hangSiren, scheduleSiren, setSirenCall } from '../src/core/siren';
import { prepareWatch, removeWatch } from '../src/core/watch';
import { answerIncident } from '../src/core/week';
import { build, repairHouse } from '../src/core/yard';

describe('the last daylight in the yard', () => {
  const base = newCampaign(11);
  const parcel = { ...base, day: 2, hoursLeft: .75, yard: { ...base.yard, houseHp: 53 } };

  it('can still save the house under an hour and offers only independent, affordable options', () => {
    const before = structuredClone(parcel);
    const offers = duskChoices(parcel)!;
    expect(offers).toMatchObject({
      incident: 'parcel', watch: { kind: 'wire' }, repair: { site: { key: 'house', hp: 53, hours: .5 }, hp: 68 },
    });
    expect(offers.build).toContain('log');
    expect(parcel).toEqual(before);
    const repaired = repairHouse(parcel);
    if (!repaired.ok) throw new Error('expected time for one repair');
    expect(duskChoices(repaired.value)).toMatchObject({ repair: null, build: ['fence'], watch: { kind: 'wire' } });
    expect(duskChoices({ ...parcel, inventory: NO_STOCK })).toMatchObject({ incident: 'parcel', repair: null, build: [], watch: null });
  });

  it('keeps the last 15 minutes usable after five fences, but rejects even one real second short', () => {
    let state: typeof parcel = { ...parcel, hoursLeft: 1.75 };
    for (const x of [2, 3, 4, 5, 15]) {
      const result = build(state, 'fence', x, 16);
      if (!result.ok) throw new Error(result.error.code);
      state = result.value;
    }
    for (let i = 0; i < 2; i++) {
      const result = repairHouse(state);
      if (!result.ok) throw new Error(result.error.code);
      state = result.value;
    }
    expect(state.hoursLeft).toBeCloseTo(.25, 12);
    const ready = pokeTins(noteFailingCamera(state)).state;
    const visitor = { ...state, day: 1, flags: { 'week.date.visitor': 1 } };
    expect(duskChoices(ready)).toMatchObject({ watch: { kind: 'wire' }, tins: true });
    expect(prepareWatch(ready, 'wire', 'grange')?.hoursLeft).toBe(0);
    expect(rigRattle(ready, 'verger')?.hoursLeft).toBe(0);
    expect(answerIncident(visitor, 'visitor', 'help')?.hoursLeft).toBe(0);
    const hoursLeft = .25 - 1 / 3600;
    expect(prepareWatch({ ...ready, hoursLeft }, 'wire', 'grange')).toBeNull();
    expect(rigRattle({ ...ready, hoursLeft }, 'verger')).toBeNull();
    expect(answerIncident({ ...visitor, hoursLeft }, 'visitor', 'help')).toBeNull();
  });

  it('skips an unaffordable site but keeps the last three minutes for a broken palisade', () => {
    const yard = { ...parcel.yard, houseHp: 1, devices: [
      { id: 1, type: 'log' as const, x: 4, y: 10, hp: 0, broken: true, facing: 0 as const },
      { id: 2, type: 'fence' as const, x: 3, y: 10, hp: 0, broken: true, facing: 0 as const },
    ] };
    const state = { ...newGame(11), yard, hoursLeft: .05, inventory: { ...NO_STOCK, wood: 1 } };
    expect(duskChoices(state)).toMatchObject({ repair: { site: { key: 2 } }, build: [] });
    expect(duskChoices({ ...state, hoursLeft: .04 })).toBeNull();
    expect(duskChoices({ ...state, inventory: NO_STOCK })).toBeNull();
  });

  it('keeps the free answer at dusk, then lets the player enter night without another prompt', () => {
    const state = { ...parcel, hoursLeft: 0 };
    expect(duskChoices(state)?.incident).toBe('parcel');
    const chosen = answerIncident(state, 'parcel', 'keep')!;
    expect(chosen.inventory.battery).toBe(state.inventory.battery + 1);
    expect(duskChoices(chosen)).toBeNull();
    expect(duskChoices({ ...newGame(2), day: 2, hoursLeft: 0 })).toBeNull();
    expect(duskChoices({ ...newGame(2), hoursLeft: .75, inventory: NO_STOCK })).toBeNull();
    expect(duskChoices({ ...newGame(2), hoursLeft: 1, inventory: NO_STOCK })).not.toBeNull();
  });

  it('keeps a rig needed in later waves, and offers a refund only if no targets remain', () => {
    const state = { ...base, day: 6, hoursLeft: .25 };
    const built = prepareWatch(state, 'chimes', 'grange')!;
    const changed = answerIncident(built, 'flood', 'keep')!;
    expect(expectedSectors(changed)).toContain('arriere');
    // Only the first pack moved away from the barn.
    expect(duskChoices(changed)).toBeNull();
    // A save with an old wave schedule may have a rig where no group ever goes.
    const old = { ...changed, flags: { ...changed.flags, 'watch.6': 5 + 2, 'week.answer.flood': 1 } };
    expect(duskChoices(old)?.watch).toEqual({ kind: 'chimes', recover: 'arriere' });
    const recovered = removeWatch(old)!;
    expect(recovered.hoursLeft).toBe(.25);
    expect(duskChoices(recovered)?.watch?.recover).toBeNull();
  });

  it('offers the pencil on later days only when there is time to put the camera tape back in', () => {
    const jam = settleTape({ ...newGame(33), day: 4, hoursLeft: .25, inventory: NO_STOCK }, 'jammed');
    expect(duskChoices(jam)).toBeNull();
    for (const day of [5, 6, 7]) {
      const morning = deserialize(serialize({ ...jam, day }))!;
      expect(duskChoices(morning)?.tape).toBe(true);
      expect(duskChoices({ ...morning, hoursLeft: .25 - 1 / 3600 })).toBeNull();
      expect(duskChoices(freeTape(morning))).toBeNull();
      for (const end of ['early', 'unplayed', 'rewound'] as const)
        expect(duskChoices(settleTape(morning, end))).toBeNull();
    }
  });

  it('leaves the last attempt at the study window to the player, only with the print and enough daylight', () => {
    const start = { ...newGame(21), day: 3, hoursLeft: .5, inventory: NO_STOCK };
    expect(duskChoices(markEpic(start, 'found.coldAshtray'))).toBeNull();
    const print = markEpic(start, 'photo');
    const last = deserialize(serialize(strayLamp(print, 'curtain')))!;
    expect(duskChoices(last)?.lamp).toBe(true);
    expect(last.flags['epic.lamp']).toBeUndefined();
    expect(duskChoices({ ...last, day: 4 })).toBeNull();
    expect(duskChoices({ ...last, hoursLeft: .25 - 1 / 3600 })).toBeNull();
    expect(duskChoices({ ...last, hoursLeft: .25 - 1e-14 })?.lamp).toBe(true);
    expect(duskChoices(strayLamp(last, 'window'))).toBeNull();
    expect(duskChoices(setLamp(print))).toBeNull();
    expect(setLamp(last).hoursLeft).toBe(0);
  });

  it('keeps the free move onto the porch at nightfall until Hugo actually takes it', () => {
    const start = { ...newGame(33), day: 2, inventory: NO_STOCK, hoursLeft: 2 };
    expect(kitchenWork(start)).toBeNull();
    const picked = markEpic(start, 'menu');
    const before = RIG_STEPS.slice(0, 4).reduce(rig, picked);
    expect(before.hoursLeft).toBe(.25);
    expect(duskChoices(before)?.kitchen).toMatchObject({ left: .25, cost: .25, done: 4, canFinish: true, porch: false });
    expect(duskChoices({ ...before, hoursLeft: .25 - 1 / 3600 })).toBeNull();
    const ready = deserialize(serialize(rig(before, 'dial')))!;
    expect(ready.hoursLeft).toBe(0);
    expect(duskChoices(ready)?.kitchen).toMatchObject({ left: 0, cost: 0, done: 5, canFinish: true, porch: true });
    expect(ready.flags['epic.stove']).toBeUndefined();
    expect(duskChoices(reserveStove(ready))).toBeNull();
  });

  it('counts completed gestures once, preserves partial work and never offers an unaffordable step', () => {
    const start = markEpic({ ...newGame(33), day: 2, hoursLeft: 2 }, 'menu');
    const first = rig(start, 'pull');
    const late = stray(first, 'mains');
    expect(kitchenWork(first)).toMatchObject({ left: 1.5, canFinish: true, done: 1 });
    expect(duskChoices(late)?.kitchen).toMatchObject({ left: 1.5, canFinish: false, done: 1 });
    const pause = { ...late, hoursLeft: .25 };
    expect(kitchenWork(pause)).toMatchObject({ cost: .5, canAdvance: false });
    expect(duskChoices(pause)?.kitchen).toBeFalsy();
    const resumed = { ...pause, day: 3, hoursLeft: 1.5 - Number.EPSILON };
    expect(kitchenWork(resumed)).toMatchObject({ left: 1.5, done: 1, canFinish: true });
    expect(kitchenWork({ ...resumed, day: 1 })).toBeNull();
    const out = RIG_STEPS.reduce(rig, resumed);
    expect(out.hoursLeft).toBe(0);
    expect(kitchenWork(out)?.porch).toBe(true);
    expect(kitchenWork(markEpic(start, 'stove'))).toBeNull();
  });

  it('respects the tins discovery and the physical siren controls without setting either one', () => {
    const dawn = { ...newGame(42), day: 2, hoursLeft: .25 };
    expect(duskChoices(dawn)?.tins).toBe(false);
    const ready = pokeTins(noteFailingCamera(dawn)).state;
    expect(duskChoices(ready)?.tins).toBe(true);
    expect(duskChoices(rigRattle(ready, 'verger')!)).toBeNull();
    const day = { ...newGame(11), day: 4 };
    const spot = LOCATIONS.townhall.spots.findIndex(spot => spot.key === 'siren');
    const found = { ...day, locations: { ...day.locations, townhall: { ...day.locations.townhall, searched: [spot] } } };
    const mounted = { ...hangSiren(setSirenCall(found), 'verger'), hoursLeft: 0 };
    expect(duskChoices(mounted)?.siren).toBe(true);
    expect(duskChoices(scheduleSiren(mounted)!)).toBeNull();
    expect(duskChoices({ ...mounted, inventory: NO_STOCK })).toBeNull();
  });
});
