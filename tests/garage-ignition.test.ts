import { describe, expect, it } from 'vitest';
import { newGame, travelTo } from '../src/core/game';
import { epicFlag, markEpic } from '../src/core/epics';
import { canLoadMoped, forceGarageKey, garageModel, garageTracings, keyForGarageModel, loadMoped, takeGarageTracing, tryGarageKey } from '../src/core/garage-ignition';
import { DAY_HOURS, LOCATIONS } from '../src/core/data/locations';
import { deserialize, serialize } from '../src/core/save';

// Pulls up at 14 h: Gérard has just left with the tow truck.
const trip = travelTo({ ...newGame(587), day: 2, hoursLeft: 5.5 }, 'garage');
if (!trip.ok) throw Error('Garage unreachable');
const start = trip.value.state;
const correct = keyForGarageModel(start.seed, garageModel(start.seed));
const take = (offset: number) => (correct + offset) % 5 + 1;

describe('Gérard’s tracings', () => {
  it('keeps the single tracing from an old save when copying a second one', () => {
    const old = markEpic(start, 'garageTracing', 3);
    expect(garageTracings(old)).toBe(0b100);
    const copied = deserialize(serialize(takeGarageTracing(old, 0)))!;
    expect(garageTracings(copied)).toBe(0b101);
    expect(epicFlag(copied, 'garageTracing')).toBe(1);
    expect(garageTracings(takeGarageTracing(copied, 2))).toBe(0b101);
  });

  it('selects only existing models and leaves daylight and the held key alone', () => {
    const held = markEpic(start, 'garageHeldKey', take(1));
    expect(garageTracings(held)).toBe(0);
    expect(takeGarageTracing(held, 3)).toBe(held);
    const next = takeGarageTracing(held, 1);
    expect(garageTracings(next)).toBe(0b010);
    expect(epicFlag(next, 'garageHeldKey')).toBe(take(1));
    expect(next.hoursLeft).toBe(held.hoursLeft);
  });
});

describe('Gérard’s ignition', () => {
  it('unlocks the ignition on day two', () => {
    const held = markEpic(start, 'garageHeldKey', take(0));
    expect(tryGarageKey({ ...held, day: 1 }).result).toBe('unavailable');
    expect(tryGarageKey(held).result).toBe('started');
  });

  it('charges each attempt and reserves daylight for the return trip', () => {
    const held = markEpic(start, 'garageHeldKey', take(0));
    const limit = LOCATIONS.garage.travelHours + .5;
    const late = { ...held, hoursLeft: limit - .25 };
    expect(tryGarageKey(late).state).toBe(late);
    const last = tryGarageKey({ ...held, hoursLeft: limit });
    expect(last.result).toBe('started');
    expect(last.state.hoursLeft).toBe(LOCATIONS.garage.travelHours);
    expect(tryGarageKey(last.state).state).toBe(last.state);
  });

  it('lets the player back out after two different wrong keys and later start the moped', () => {
    const first = tryGarageKey(markEpic(start, 'garageHeldKey', take(1)));
    expect(first.result).toBe('wrong');
    expect(forceGarageKey(first.state)).toBe(first.state);
    expect(tryGarageKey(first.state).result).toBe('wrong');
    const second = tryGarageKey(markEpic(first.state, 'garageHeldKey', take(2)));
    expect(second.result).toBe('resists');
    expect(second.state.hoursLeft).toBe(start.hoursLeft - 1);
    const success = tryGarageKey(markEpic(second.state, 'garageHeldKey', take(0)));
    expect(success.result).toBe('started');
    expect(success.state.hoursLeft).toBe(start.hoursLeft - 1.5);
    expect(epicFlag(success.state, 'garageKey')).toBe(1);
    const broken = forceGarageKey(second.state);
    expect(broken.hoursLeft).toBe(second.state.hoursLeft);
    const resumed = deserialize(serialize(broken))!;
    expect(epicFlag(resumed, 'garageStarterBroken')).toBe(1);
    expect(epicFlag(resumed, 'garageKey')).toBe(0);
    expect(tryGarageKey(markEpic(resumed, 'garageHeldKey', take(0))).result).toBe('unavailable');
  });

  it('refuses every key while Gérard is at his bench and accepts once he is out', () => {
    const held = markEpic(start, 'garageHeldKey', take(0));
    for (const hoursLeft of [DAY_HOURS, 5.25]) {
      const watched = { ...held, hoursLeft };
      expect(tryGarageKey(watched)).toEqual({ state: watched, result: 'unavailable' });
    }
    expect(tryGarageKey({ ...held, hoursLeft: 5 }).result).toBe('started');
    // After his night nobody is at the bench at any hour.
    expect(tryGarageKey({ ...held, day: 5, hoursLeft: DAY_HOURS }).result).toBe('started');
    expect(tryGarageKey({ ...held, day: 4, hoursLeft: DAY_HOURS }).result).toBe('unavailable');

    const strained = tryGarageKey(markEpic(tryGarageKey(markEpic(start, 'garageHeldKey', take(1))).state, 'garageHeldKey', take(2))).state;
    const morning = { ...strained, day: 3, hoursLeft: DAY_HOURS };
    expect(forceGarageKey(morning)).toBe(morning);
    expect(epicFlag(forceGarageKey({ ...morning, hoursLeft: 5 }), 'garageStarterBroken')).toBe(1);
  });

  it('keeps an unlocked moped out of the boot until he has left', () => {
    const unlocked = tryGarageKey(markEpic(start, 'garageHeldKey', take(0))).state;
    const morning = { ...unlocked, day: 3, hoursLeft: DAY_HOURS };
    expect(canLoadMoped(morning)).toBe(false);
    expect(loadMoped(morning)).toBe(morning);
    const afternoon = { ...morning, hoursLeft: 5 };
    expect(canLoadMoped(afternoon)).toBe(true);
    const loaded = loadMoped(afternoon);
    expect(epicFlag(loaded, 'loaded')).toBe(1);
    expect(loadMoped(loaded)).toBe(loaded);
    expect(canLoadMoped(start)).toBe(false);
    expect(canLoadMoped({ ...afternoon, where: 'home' })).toBe(false);
  });
});
