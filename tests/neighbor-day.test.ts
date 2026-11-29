import { describe, expect, it } from 'vitest';
import { BOSS_NIGHT } from '../src/core/data/locations';
import { arriveHome, leaveLocation, newGame, travelTo } from '../src/core/game';
import { chiefGreeting, MOWER_RETURN_LINES, mowerReturnLine, neighborDay } from '../src/core/neighbor-day';
import { NEIGHBOR_IDS, type GameState, type Result } from '../src/core/types';
import { en } from '../src/i18n/en';
import { fr } from '../src/i18n/fr';

function unwrap<T>(result: Result<T, unknown>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  return result.value;
}

describe('a neighbour’s day', () => {
  it('is his last on the day of his night, and only then', () => {
    for (const id of NEIGHBOR_IDS) {
      const night = BOSS_NIGHT[id];
      for (let day = 1; day <= 8; day++) expect(neighborDay(id, day).lastDay).toBe(day === night);
    }
  });

  it('gives the Mower one note on day 1 and another on day 2', () => {
    expect(neighborDay('mower', 1)).toEqual({ lastDay: false, note: 'usual' });
    expect(neighborDay('mower', 2)).toEqual({ lastDay: true, note: 'lastDay' });
  });

  it('keeps Gérard’s usual note on days 1 to 3 and changes it on day 4', () => {
    for (const day of [1, 2, 3]) expect(neighborDay('mechanic', day)).toEqual({ lastDay: false, note: 'usual' });
    expect(neighborDay('mechanic', 4)).toEqual({ lastDay: true, note: 'lastDay' });
  });

  it.each(['mail', 'chief', 'mayor'] as const)('keeps the usual note of %s until the day of the night, and changes it then', id => {
    for (let day = 1; day < BOSS_NIGHT[id]; day++) expect(neighborDay(id, day)).toEqual({ lastDay: false, note: 'usual' });
    expect(neighborDay(id, BOSS_NIGHT[id])).toEqual({ lastDay: true, note: 'lastDay' });
  });

  it('has a last-day line of its own in both languages for every neighbour', () => {
    for (const id of NEIGHBOR_IDS) {
      expect(neighborDay(id, BOSS_NIGHT[id]).note).toBe('lastDay');
      for (const table of [fr, en]) {
        const lines = table.neighbor[id];
        expect(lines.lastDayNote.length, id).toBeGreaterThan(0);
        expect(lines.lastDayNote, id).not.toBe(lines.firstNote);
      }
    }
  });

  it('never has a neighbour say the word on the last day', () => {
    for (const id of NEIGHBOR_IDS) {
      expect(fr.neighbor[id].lastDayNote, id).not.toMatch(/mord|morsure|infect|zombie/i);
      expect(en.neighbor[id].lastDayNote, id).not.toMatch(/bite|bitten|infect|zombie/i);
    }
  });

  it('still tells the Chief’s rule of two places on his last day, since his note shows at every visit', () => {
    expect(fr.neighbor.chief.lastDayNote.startsWith('Deux endroits')).toBe(true);
    expect(en.neighbor.chief.lastDayNote.startsWith('Two places')).toBe(true);
  });

  it('has the Chief say “two places” once on a card: in his own line, or in the note of his last day', () => {
    expect(chiefGreeting(true, false)).toBe('first');
    expect(chiefGreeting(false, false)).toBe('later');
    expect(chiefGreeting(true, true)).toBe('later');
    expect(fr.neighbor.chief.first).toContain('Deux endroits, pas un de plus');
    expect(en.neighbor.chief.first).toContain('Two places, not one more');
    expect(fr.neighbor.chief.later).not.toMatch(/endroits/);
  });

  it('calls her la Maire wherever the game writes her name', () => {
    expect(fr.neighbor.mayor.name).toBe('La Maire');
    expect(fr.enemy.mayor).toBe('La Maire');
    expect(fr.neighbor.mayor.escaped.startsWith('La Maire ')).toBe(true);
    const written = JSON.stringify(fr, (key, value) => (key === 'voice' ? undefined : value));
    expect(written).not.toMatch(/\b(le|du|au) maire\b/i);
  });

  it('says of the neighbour of the night that he spent it outdoors, which stays true once he has been met', () => {
    expect(fr.day.tonightBoss).toBe('{name} a passé la nuit dehors.');
    expect(en.day.tonightBoss).toBe('{name} spent the night outdoors.');
  });

  it('writes both of the Mower’s notes so that they follow the time lost', () => {
    expect(fr.neighbor.mower.firstNote.startsWith('à ')).toBe(true);
    expect(fr.neighbor.mower.lastDayNote.startsWith('à ')).toBe(true);
    expect(en.neighbor.mower.firstNote.startsWith('looking ')).toBe(true);
    expect(en.neighbor.mower.lastDayNote.startsWith('looking ')).toBe(true);
  });
});

describe('coming back to the Mower the same day', () => {
  it('alternates his remarks from one return to the next, and from one day to the next', () => {
    expect(MOWER_RETURN_LINES).toBe(2);
    expect([2, 3, 4, 5].map(visit => mowerReturnLine(1, visit))).toEqual([0, 1, 0, 1]);
    expect([2, 3, 4, 5].map(visit => mowerReturnLine(2, visit))).toEqual([1, 0, 1, 0]);
  });

  it('gives the same remark for the same return, however often it is asked', () => {
    expect(mowerReturnLine(1, 2)).toBe(mowerReturnLine(1, 2));
    // A first visit never shows a return remark; asking anyway stays within the lines.
    expect(mowerReturnLine(1, 1)).toBe(0);
    expect(mowerReturnLine(0, 0)).toBe(0);
  });

  const back = (state: GameState) => unwrap(travelTo(unwrap(arriveHome(unwrap(leaveLocation(state)).state)).state, 'shed'));

  it('numbers the day’s meetings, which is what picks the remark', () => {
    const first = unwrap(travelTo(newGame(3), 'shed'));
    expect(first.meeting).toMatchObject({ neighbor: 'mower', first: true, visit: 1, hoursLost: 0.25 });
    const second = back(first.state);
    expect(second.meeting).toMatchObject({ first: false, visit: 2, hoursLost: 0 });
    const third = back(second.state);
    expect(third.meeting).toMatchObject({ first: false, visit: 3, hoursLost: 0 });
    expect(third.state.flags['met:mower:1']).toBe(3);
  });

  it('reads a save that only knew he had been met as one meeting so far', () => {
    const met = unwrap(travelTo({ ...newGame(3), flags: { 'met:mower:1': 1 } }, 'shed'));
    expect(met.meeting).toMatchObject({ first: false, visit: 2, hoursLost: 0 });
  });
});
