import { describe, expect, it } from 'vitest';
import { BOSS_NIGHT, DAY_HOURS, DAY_START_HOUR } from '../src/core/data/locations';
import { epicFlag, markEpic } from '../src/core/epics';
import { newGame, travelTo } from '../src/core/game';
import { canOpenGarageDrawer, garageDrawerDay, garageDrawerOpen, openGarageDrawer } from '../src/core/garage-drawer';
import { mechanicInvoice } from '../src/core/mechanic-invoice';
import { deserialize, serialize } from '../src/core/save';
import type { GameState } from '../src/core/types';

/** Daylight left when the clock reads `hour`. */
const at = (hour: number) => DAY_HOURS + DAY_START_HOUR - hour;

/** Standing in the garage on `day` when the clock reads `hour`. */
function inGarage(day: number, hour: number, from: GameState = newGame(587)): GameState {
  const trip = travelTo({ ...from, day, phase: 'day', where: 'home', hoursLeft: at(hour) + 0.5 }, 'garage');
  if (!trip.ok) throw new Error(JSON.stringify(trip.error));
  return trip.value.state;
}

describe('Gérard’s workbench drawer', () => {
  it('is shut and stays shut while he is at his bench', () => {
    for (const day of [1, 2, 3, 4]) {
      const morning = inGarage(day, 10);
      expect(garageDrawerOpen(morning)).toBe(false);
      expect(canOpenGarageDrawer(morning)).toBe(false);
      expect(openGarageDrawer(morning)).toBe(morning);
    }
    // Pulled yesterday afternoon, or even earlier today: with him at the bench it reads shut.
    expect(garageDrawerOpen(markEpic(inGarage(3, 13.75), 'garageDrawerDay', 3))).toBe(false);
  });

  it('can be pulled open once he is out with the tow truck, and from the day he is gone', () => {
    for (const day of [1, 2, 3, 4]) {
      const afternoon = inGarage(day, 14);
      expect(garageDrawerOpen(afternoon)).toBe(false);
      expect(canOpenGarageDrawer(afternoon)).toBe(true);
      const pulled = openGarageDrawer(afternoon);
      expect(garageDrawerDay(pulled)).toBe(day);
      expect(garageDrawerOpen(pulled)).toBe(true);
    }
    const empty = inGarage(BOSS_NIGHT.mechanic + 1, 8);
    expect(canOpenGarageDrawer(empty)).toBe(true);
    expect(garageDrawerOpen(empty)).toBe(false);
    expect(garageDrawerOpen(openGarageDrawer(empty))).toBe(true);
  });

  it('is only pulled by someone standing in the workshop by day', () => {
    const home = { ...newGame(587), day: 5 };
    expect(canOpenGarageDrawer(home)).toBe(false);
    expect(openGarageDrawer(home)).toBe(home);
    const night: GameState = { ...inGarage(5, 15), phase: 'night' };
    expect(openGarageDrawer(night)).toBe(night);
  });

  it('costs no daylight, makes no noise and is not put on the bill', () => {
    const afternoon = inGarage(2, 14.5);
    const pulled = openGarageDrawer(afternoon);
    expect(pulled).toEqual({ ...afternoon, flags: { ...afternoon.flags, 'epic.garageDrawerDay': 2 } });
    expect(mechanicInvoice(pulled)).toEqual(mechanicInvoice(afternoon));
    // A second pull changes nothing at all.
    expect(openGarageDrawer(pulled)).toBe(pulled);
  });

  it('is shut again by Gérard every morning he is there, and stays shut that afternoon until it is pulled again', () => {
    const pulled = openGarageDrawer(inGarage(2, 15));
    const nextMorning = inGarage(3, 9, pulled);
    expect(garageDrawerOpen(nextMorning)).toBe(false);
    const nextAfternoon = inGarage(3, 15, pulled);
    expect(garageDrawerOpen(nextAfternoon)).toBe(false);
    const again = openGarageDrawer(nextAfternoon);
    expect(garageDrawerDay(again)).toBe(3);
    expect(garageDrawerOpen(again)).toBe(true);
  });

  it('stays open for good once it was pulled on his last day or after: nobody came back to shut it', () => {
    const lastDay = openGarageDrawer(inGarage(BOSS_NIGHT.mechanic, 15));
    expect(garageDrawerOpen(inGarage(BOSS_NIGHT.mechanic + 1, 8, lastDay))).toBe(true);
    expect(garageDrawerOpen(inGarage(7, 16, lastDay))).toBe(true);
    const after = openGarageDrawer(inGarage(5, 9));
    expect(garageDrawerOpen(inGarage(6, 9, after))).toBe(true);
    expect(openGarageDrawer(inGarage(6, 9, after))).toEqual(inGarage(6, 9, after));
    // Pulled on day 3: he was at his bench the next morning, and it does not reopen by itself after he is gone.
    const earlier = openGarageDrawer(inGarage(3, 15));
    expect(garageDrawerOpen(inGarage(5, 9, earlier))).toBe(false);
  });

  it('survives a save, and an older save starts with the drawer shut and keeps its tracings', () => {
    const pulled = openGarageDrawer(inGarage(4, 15));
    const resumed = deserialize(serialize(pulled))!;
    expect(garageDrawerDay(resumed)).toBe(4);
    expect(garageDrawerOpen(resumed)).toBe(true);

    const older = markEpic(markEpic(inGarage(3, 15), 'garageTracing', 2), 'garageTracings', 0b010);
    expect(older.flags['epic.garageDrawerDay']).toBeUndefined();
    const loaded = deserialize(serialize(older))!;
    expect(garageDrawerOpen(loaded)).toBe(false);
    expect(canOpenGarageDrawer(loaded)).toBe(true);
    const reopened = openGarageDrawer(loaded);
    expect(garageDrawerOpen(reopened)).toBe(true);
    expect(epicFlag(reopened, 'garageTracing')).toBe(2);
    expect(epicFlag(reopened, 'garageTracings')).toBe(0b010);
  });

  it('reads a damaged flag as a drawer nobody pulled', () => {
    const afternoon = inGarage(5, 9);
    for (const value of [-1, 0, 1.5, Number.NaN]) {
      expect(garageDrawerOpen({ ...afternoon, flags: { ...afternoon.flags, 'epic.garageDrawerDay': value } })).toBe(false);
    }
  });
});
