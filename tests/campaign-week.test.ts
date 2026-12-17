import { expect, it } from 'vitest';
import { chapterWaiting } from '../src/core/chapters';
import { LAST_NIGHT } from '../src/core/data/waves';
import { arriveHome, concludeNight, leaveLocation, newGame, searchSpot, settleOrchard, settleRadio, settleShed, startNextDay, startNight, travelTo } from '../src/core/game';
import { NightSim } from '../src/core/night';
import { deskFor, outageFor } from '../src/core/orchard';
import { allyFor } from '../src/core/radio';
import { deserialize, serialize } from '../src/core/save';
import { shellsOf } from '../src/core/shells';
import { SECTOR_IDS, type GameState, type Result } from '../src/core/types';
import { repairAll, repairBarricade, repairHouse } from '../src/core/yard';
import { layout, operateDesk } from './operator';

function unwrap<T>(result: Result<T, unknown>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  return result.value;
}

function reload(state: GameState) {
  const restored = deserialize(serialize(state));
  expect(restored).toEqual(state);
  return restored!;
}

it('plays seven nights across reloads, settling each dawn once and retaining the victory', () => {
  let state = unwrap(travelTo(newGame(11), 'hardware')).state;
  for (const spot of [0, 3, 4]) state = unwrap(searchSpot(state, spot)).state;
  const road = unwrap(leaveLocation(reload(state))).state;
  state = unwrap(arriveHome(reload(road))).state;
  // Provide a reference yard and repair supplies. Damage, ammunition and story carry over all week.
  state = layout({ ...state, inventory: { ...state.inventory, wood: 80, scrap: 80, wire: 40, springs: 30, battery: 20 } }, 6);
  const chapters = [];
  for (let day = 1; day <= LAST_NIGHT; day++) {
    expect(state).toMatchObject({ day, phase: 'day' });
    const repaired = repairAll(state);
    if (repaired.ok) state = repaired.value.state;
    for (const sector of SECTOR_IDS) {
      for (;;) {
        const door = repairBarricade(state, sector);
        if (!door.ok) break;
        state = door.value;
      }
    }
    const house = repairHouse(state);
    if (house.ok) state = house.value;
    state = unwrap(startNight(reload(state)));
    const sim = new NightSim(day, state.yard, state.seed, outageFor(state), deskFor(state), allyFor(state), null, null, shellsOf(state));
    for (let tick = 0; tick < 60 * 900 && sim.outcome === 'ongoing'; tick++) {
      operateDesk(sim);
      sim.step(1 / 60);
    }
    expect(sim.outcome, 'night ' + day).toBe('survived');
    state = reload(concludeNight(state, sim));
    expect(state.lastNight?.night).toBe(day);
    if (day === LAST_NIGHT) break;
    const chapter = chapterWaiting(state);
    if (chapter) {
      chapters.push([day, chapter]);
      expect(startNextDay(state)).toBe(state);
    }
    switch (chapter) {
      case 'orchard': state = unwrap(settleOrchard(state, 'spared')); break;
      case 'shed': state = unwrap(settleShed(state, { ending: 'freed', learned: [], hours: 1 })); break;
      case 'radio': state = unwrap(settleRadio(state, { ending: 'off', answer: null, sighted: [], hours: .5 })); break;
      default: state = startNextDay(state);
    }
  }
  expect(chapters).toEqual([[2, 'orchard'], [4, 'shed'], [6, 'radio']]);
  expect(state).toMatchObject({ phase: 'held', day: 7, orchard: 'spared', shed: 'freed', radio: { stage: 'done' } });
}, 15000);
