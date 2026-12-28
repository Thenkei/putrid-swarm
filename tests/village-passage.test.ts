import { describe, expect, it } from 'vitest';
import { BOSS_NIGHT, LOCATIONS } from '../src/core/data/locations';
import { markEpic } from '../src/core/epics';
import { newGame, roundTripHours } from '../src/core/game';
import { hearTip } from '../src/core/roadside';
import type { GameState } from '../src/core/types';
import { villageResident } from '../src/render/village-life';
import { reachableNotes } from '../src/scenes/outing-notes';

const day = (day: number): GameState => ({...newGame(11), day});
const spare = (s: GameState) => reachableNotes(s).find(n => n.tag === 'spare');

describe('the village as seen from the road', () => {
  it('only shows a living resident after the door unlocks and through their last day', () => {
    for (const { id, neighbor, unlockDay } of Object.values(LOCATIONS)) {
      if (!neighbor) {
        expect(villageResident(day(4), id)).toBeNull();
        continue;
      }
      if (unlockDay > 1) expect(villageResident(day(unlockDay - 1),id)).toBeNull();
      expect(villageResident(day(BOSS_NIGHT[neighbor]), id)).toBe(neighbor);
      expect(villageResident(day(BOSS_NIGHT[neighbor] + 1), id)).toBeNull();
    }
  });

  it('never draws the carrier twice on Monday or Gérard after 14:00', () => {
    expect(villageResident(day(2),'post')).toBeNull();
    expect(villageResident(hearTip(day(2),'mail'),'post')).toBe('mail');
    expect(villageResident({...day(3),hoursLeft:5 + 1/60},'garage')).toBe('mechanic');
    expect(villageResident({...day(3),hoursLeft:5},'garage')).toBeNull();
  });

  it('keeps the grocery lead without the conversation and removes it when taken, expired or unreachable', () => {
    const next = markEpic(day(3),'burnNight',2);
    expect(spare(day(3))).toBeUndefined();
    expect(spare(next)?.place).toBe('grocery');
    expect(spare(markEpic(next,'grillTalk'))?.words).not.toBe(spare(next)?.words);
    expect(spare(markEpic(next,'spare'))).toBeUndefined();
    expect(spare({...next, day:6})).toBeUndefined();
    expect(spare({...next, hoursLeft:roundTripHours(LOCATIONS.grocery) - 1/60})).toBeUndefined();
  });
});
