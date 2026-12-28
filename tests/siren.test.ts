import { afterEach, describe, expect, it, vi } from 'vitest';
import { beatSteps, keepBeatsSeen, withBeatSeen } from '../src/core/beats';
import { BOSS } from '../src/core/data/enemies';
import { BOSS_NIGHT, LOCATIONS } from '../src/core/data/locations';
import { NIGHT_LEAD_IN, planForNight, SIREN_SECTORS, sirenPackFor } from '../src/core/data/waves';
import { epicFlag } from '../src/core/epics';
import { arriveHome, leaveLocation, newGame, searchSpot, travelTo } from '../src/core/game';
import { slipInBox } from '../src/core/mailbox';
import { NightSim } from '../src/core/night';
import { deserialize, serialize } from '../src/core/save';
import {
  armSiren, canHangSiren, canPlanSiren, canSetSirenCall, canStraySiren, hangSiren, hasSiren, hearSirenTest, mayorHeardCall, recordMayorHeard, scheduleSiren, setSirenCall,
  SIREN_HOURS, SIREN_MAYOR_FLAG, SIREN_TEST_DAY, SIREN_TEST_HOURS_LEFT, SIREN_WORK_HOURS, SIREN_WRONG_TURNS, sirenCalled, sirenDawn, sirenForNight, sirenInGrass, sirenLead,
  sirenOnCall, sirenOnDesk, sirenPole, sirenReady, sirenStage, sirenStrayed, sirenStrayHours, sirenTestDue, sirenTestHeard, sirenWrongTurnHours, straySiren,
} from '../src/core/siren';
import type { GameState, Result } from '../src/core/types';
import { en } from '../src/i18n/en';
import { fr } from '../src/i18n/fr';
import { daybreakOf, rememberDaybreak } from '../src/scenes/day-retry';

const STEP = 1 / 60;
const SPOT = LOCATIONS.townhall.spots.findIndex(spot => spot.key === 'siren');

function unwrap<T>(result: Result<T, unknown>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  return result.value;
}

const on = (day: number, state: GameState = newGame(12)): GameState => ({ ...state, day, phase: 'day', where: 'home' });
/** The box on the desk at home, as it came. */
const withBox = (day = 4, state: GameState = newGame(12)): GameState => {
  const home = on(day, state);
  return { ...home, locations: { ...home.locations, townhall: { ...home.locations.townhall, searched: [...home.locations.townhall.searched, SPOT] } } };
};
const set = (state: GameState, side: (typeof SIREN_SECTORS)[number] = 'verger'): GameState => hangSiren(setSirenCall(state), side);
const dawn = (state: GameState): GameState => ({ ...state, phase: 'morning' });

describe('the box brought home from the town hall', () => {
  it('is found under the lectern, and nothing can be done with it before it is on the desk', () => {
    const start = on(4);
    expect(hasSiren(start)).toBe(false);
    expect(sirenOnDesk(start)).toBe(false);
    const there = unwrap(travelTo(start, 'townhall')).state;
    const got = unwrap(searchSpot(there, SPOT)).state;
    expect(hasSiren(got)).toBe(true);
    expect(sirenOnDesk(got)).toBe(false);
    expect(setSirenCall(got)).toBe(got);
    expect(scheduleSiren(got)).toBeNull();
    const home = unwrap(arriveHome(unwrap(leaveLocation(got)).state)).state;
    expect(sirenOnDesk(home)).toBe(true);
    expect(sirenStage(home)).toBe('desk');
  });

  it('takes two gestures, in either order: the selector forced onto the call, the box hung on a post', () => {
    const home = withBox();
    expect(canPlanSiren(home)).toBe(false);
    const called = setSirenCall(home);
    expect(sirenOnCall(called)).toBe(true);
    expect(called.hoursLeft).toBe(home.hoursLeft - SIREN_HOURS.call);
    expect(sirenReady(called)).toBe(false);
    const hung = hangSiren(home, 'portail');
    expect(sirenPole(hung)).toBe('portail');
    expect(hung.hoursLeft).toBe(home.hoursLeft - SIREN_HOURS.hang);
    expect(sirenReady(hung)).toBe(false);
    for (const both of [hangSiren(called, 'portail'), setSirenCall(hung)]) {
      expect(sirenReady(both)).toBe(true);
      expect(both.hoursLeft).toBe(home.hoursLeft - SIREN_WORK_HOURS);
      expect(sirenStage(both)).toBe('works');
      expect(canPlanSiren(both)).toBe(true);
    }
    expect(SIREN_WORK_HOURS).toBe(0.75);
  });

  it('makes a gesture once, and carries the box to the other post for the same half hour', () => {
    const called = setSirenCall(withBox());
    expect(canSetSirenCall(called)).toBe(false);
    expect(setSirenCall(called)).toBe(called);
    const hung = hangSiren(called, 'verger');
    expect(canHangSiren(hung, 'verger')).toBe(false);
    expect(hangSiren(hung, 'verger')).toBe(hung);
    const moved = hangSiren(hung, 'portail');
    expect(sirenPole(moved)).toBe('portail');
    expect(moved.hoursLeft).toBe(hung.hoursLeft - SIREN_HOURS.hang);
  });

  it('is not worked on in daylight the day no longer has', () => {
    const late = { ...withBox(), hoursLeft: 0.1 };
    expect(setSirenCall(late)).toBe(late);
    expect(hangSiren(late, 'verger')).toBe(late);
    for (const turn of SIREN_WRONG_TURNS) expect(straySiren(late, turn)).toBe(late);
  });

  it('takes no battery while it is on TEST or still on the desk: there is no silent failure', () => {
    const home = withBox();
    for (const half of [home, setSirenCall(home), hangSiren(home, 'verger')]) {
      expect(canPlanSiren(half)).toBe(false);
      expect(scheduleSiren(half)).toBeNull();
      expect(armSiren(half)).toBe(half);
    }
  });
});

describe('what the lid says not to do', () => {
  it('is offered beside the gesture it stands in for, and not after it', () => {
    const home = withBox();
    expect(SIREN_WRONG_TURNS.map(turn => canStraySiren(home, turn))).toEqual([true, true]);
    expect(canStraySiren(setSirenCall(home), 'test')).toBe(false);
    expect(canStraySiren(setSirenCall(home), 'gutter')).toBe(true);
    expect(canStraySiren(hangSiren(home, 'verger'), 'gutter')).toBe(false);
    expect(canStraySiren(hangSiren(home, 'verger'), 'test')).toBe(true);
  });

  it('costs its daylight and nothing else, once: no battery, no selector moved, nothing hung', () => {
    const home = withBox();
    const tested = straySiren(home, 'test');
    expect(tested.hoursLeft).toBe(home.hoursLeft - sirenWrongTurnHours('test'));
    expect(tested.inventory).toEqual(home.inventory);
    expect(sirenOnCall(tested)).toBe(false);
    expect(sirenStrayed(tested, 'test')).toBe(true);
    expect(straySiren(tested, 'test')).toBe(tested);
    expect(sirenStage(tested)).toBe('works');
    const screwed = straySiren(tested, 'gutter');
    expect(screwed.hoursLeft).toBe(tested.hoursLeft - sirenWrongTurnHours('gutter'));
    expect(sirenPole(screwed)).toBeNull();
    expect(sirenStrayHours(screwed)).toBe(0.75);
    // Both taken, the work costs twice what it should; the gestures are still there to make.
    expect(sirenStrayHours(screwed)).toBe(SIREN_WORK_HOURS);
    expect(sirenReady(set(screwed))).toBe(true);
  });
});

describe('the battery', () => {
  it('goes in once, for the night of that day, from the post the box hangs on', () => {
    const ready = set(withBox(), 'verger');
    expect(scheduleSiren({ ...ready, inventory: { ...ready.inventory, battery: 0 } })).toBeNull();
    const armed = scheduleSiren(ready)!;
    expect(armed.inventory.battery).toBe(ready.inventory.battery - 1);
    expect(armed.hoursLeft).toBe(ready.hoursLeft);
    expect(sirenStage(armed)).toBe('armed');
    const loaded = deserialize(serialize(armed))!;
    expect(sirenForNight(loaded)).toBe('verger');
    // Nothing is left to set: neither the post nor another battery.
    expect(scheduleSiren(loaded)).toBeNull();
    expect(hangSiren(loaded, 'portail')).toBe(loaded);
    expect(sirenForNight({ ...loaded, day: 5 })).toBeNull();
  });

  it('serves once a run: the days after, the box is in the grass and takes nothing', () => {
    const armed = armSiren(set(withBox(), 'portail'));
    expect(sirenCalled(armed)).toBe(false);
    expect(sirenOnDesk(armed)).toBe(true);
    expect(sirenCalled(dawn(armed))).toBe(true);
    const next = on(5, armed);
    expect(sirenOnDesk(next)).toBe(false);
    expect(sirenInGrass(next)).toBe('portail');
    expect(canPlanSiren(next)).toBe(false);
    expect(armSiren(next)).toBe(next);
    expect(sirenForNight(next)).toBeNull();
    expect(sirenInGrass(on(7, armed))).toBe('portail');
  });

  it('can wait for another night: a box set on day 4 calls on the day its battery goes in', () => {
    const ready = set(withBox(4));
    const later = on(6, ready);
    expect(canPlanSiren(later)).toBe(true);
    expect(sirenForNight(armSiren(later))).toBe('verger');
  });

  it('moves the forecast pack only, and feeds the side to the night', () => {
    for (const day of [4, 5, 6, 7]) {
      const original = planForNight(day);
      const moved = sirenPackFor(day)!;
      for (const side of SIREN_SECTORS) {
        const diverted = planForNight(day, side);
        expect(diverted.waves.map(wave => wave.groups.map(group => group.count))).toEqual(original.waves.map(wave => wave.groups.map(group => group.count)));
        for (const [w, wave] of diverted.waves.entries()) {
          wave.groups.forEach((group, g) => {
            expect(group).toEqual(w + 1 === moved.wave && g === moved.group ? { ...moved.pack, sector: side } : original.waves[w]!.groups[g]);
          });
        }
      }
    }
    const { yard, seed } = newGame(12);
    const sim = new NightSim(4, yard, seed, null, null, null, 'verger');
    // The first wave's first pack, which the siren moved, once the quiet at dusk is over.
    for (let i = 0; i < 60 * (NIGHT_LEAD_IN + 1); i++) sim.step(STEP);
    expect(sim.drainEvents().find(event => event.type === 'spawn')).toEqual({ type: 'spawn', enemy: 'shambler', sector: 'verger' });
  });

  it('turns only the ones who walk: the pack it moves is never an animal', () => {
    for (const day of [4, 5, 6, 7]) expect(['shambler', 'runner', 'brute']).toContain(sirenPackFor(day)!.pack.type);
  });
});

describe('the Wednesday test', () => {
  it('sounds once, at noon on day 4, wherever he is, and changes nothing but the notebook', () => {
    expect(SIREN_TEST_DAY).toBe(4);
    const morning = on(4);
    expect(sirenTestDue(morning)).toBe(false);
    expect(hearSirenTest(morning)).toBe(morning);
    const noon = { ...morning, hoursLeft: SIREN_TEST_HOURS_LEFT };
    expect(sirenTestDue(noon)).toBe(true);
    expect(sirenTestDue({ ...noon, where: 'townhall' } as GameState)).toBe(true);
    const heard = hearSirenTest(noon);
    expect(sirenTestHeard(heard)).toBe(true);
    expect(epicFlag(heard, 'found.sirenNoon')).toBe(1);
    expect({ ...heard, flags: {} }).toEqual({ ...noon, flags: {} });
    expect(sirenTestDue(heard)).toBe(false);
    expect(hearSirenTest(heard)).toBe(heard);
  });

  it('is not heard on another day, nor at night', () => {
    for (const day of [3, 5]) expect(sirenTestDue({ ...on(day), hoursLeft: 2 })).toBe(false);
    expect(sirenTestDue({ ...on(4), hoursLeft: 0, phase: 'night' })).toBe(false);
  });

  it('comes at the hour the delivery slip turns up, and takes nothing from it', () => {
    const noon = { ...on(4), hoursLeft: SIREN_TEST_HOURS_LEFT };
    expect(slipInBox(hearSirenTest(noon))).toBe(slipInBox(noon));
  });

  it('leaves a lead on the town hall, from noon until the box is taken', () => {
    const noon = { ...on(4), hoursLeft: SIREN_TEST_HOURS_LEFT };
    expect(sirenLead(noon)).toBe(false);
    const heard = hearSirenTest(noon);
    expect(sirenLead(heard)).toBe(true);
    expect(sirenLead(on(5, heard))).toBe(true);
    expect(sirenLead(withBox(4, heard))).toBe(false);
    expect(fr.siren.lead).not.toMatch(/pupitre|boîtier/i);
    expect(en.siren.lead).not.toMatch(/lectern|box/i);
  });
});

describe('what the call leaves', () => {
  it('lies trampled at the foot of its post at dawn, and for the rest of the week', () => {
    const armed = armSiren(set(withBox(5), 'verger'));
    expect(sirenDawn(armed)).toBeNull();
    expect(sirenDawn(dawn(armed))).toBe('trampled');
    expect(sirenDawn(dawn(on(6, armed)))).toBeNull();
    expect(sirenInGrass(dawn(armed))).toBe('verger');
  });

  it('says once that it spent a night on its post with no battery', () => {
    const hung = set(withBox(4));
    expect(sirenDawn(dawn(hung))).toBe('idle');
    expect(sirenDawn(dawn(on(5, hung)))).toBeNull();
    expect(sirenDawn(dawn(withBox(4)))).toBeNull();
    // Moved on a later day, it does not say it again.
    expect(sirenDawn(dawn(hangSiren(on(5, hung), 'portail')))).toBeNull();
  });

  it('has the Mayor say, the day after and once, that she counted three cycles', () => {
    const called = armSiren(set(withBox(4)));
    expect(mayorHeardCall(called)).toBe(false);
    const after = on(5, called);
    expect(mayorHeardCall(after)).toBe(true);
    const said = recordMayorHeard(after);
    expect(mayorHeardCall(said)).toBe(false);
    expect(epicFlag(said, 'found.sirenMayor')).toBe(1);
    expect(recordMayorHeard(said)).toBe(said);
    // Two days after, or on her last day, she says nothing of it.
    expect(mayorHeardCall(on(6, called))).toBe(false);
    expect(mayorHeardCall(on(7, armSiren(set(withBox(6)))))).toBe(false);
    expect(mayorHeardCall(on(6, armSiren(set(withBox(5)))))).toBe(true);
    expect(recordMayorHeard(on(5))).toEqual(on(5));
  });

  it('never has her take an order: her line is a question, and her rule on night 7 is her own', () => {
    expect(fr.neighbor.mayor.sirenHeard).toMatch(/J’ai compté trois cycles/);
    expect(fr.beat.siren.mayor).toBe('Au premier cycle, la Maire a baissé son mégaphone. Elle a toujours laissé passer la sirène. Elle reprendra après.');
    expect(en.beat.siren.mayor).toMatch(/She has always let the siren pass/);
  });
});

describe('the page the night stops on', () => {
  const texts = (state: Pick<GameState, 'flags'>): (string | undefined)[] => beatSteps(state, 'siren').flatMap(step => [step.text, ...(step.more ?? []).map(line => line.text)]);

  it('shows the rule in two pages, habit before noise, with Hugo counting on the second', () => {
    const steps = beatSteps({ flags: {} }, 'siren');
    expect(steps.map(step => step.title)).toEqual(['siren.title', 'siren.title']);
    expect(steps.map(step => step.voice)).toEqual([undefined, 'vo_siren_call']);
    expect(texts({ flags: {} })).toEqual(['beat.siren.press', 'beat.siren.turn', 'beat.siren.rule']);
    expect(fr.siren.title).toBe('L’essai du mercredi');
    expect(fr.beat.siren.turn).toMatch(/Premier cycle : pas un ne bronche\. C’est l’essai/);
    expect(fr.beat.siren.rule).toMatch(/Seuls ceux qui marchent.*Une batterie, un appel\./);
  });

  it('adds the line about the Mayor only when she is in the yard as it sounds', () => {
    expect(texts({ flags: { [SIREN_MAYOR_FLAG]: 1 } })).toEqual(['beat.siren.press', 'beat.siren.turn', 'beat.siren.mayor', 'beat.siren.rule']);
    expect(texts({ flags: { [SIREN_MAYOR_FLAG]: 0 } })).not.toContain('beat.siren.mayor');
  });

  it('comes back as one card on a night played again', () => {
    const lost = withBeatSeen(armSiren(set(withBox())), 'siren');
    const again = keepBeatsSeen(armSiren(set(withBox())), lost);
    expect(texts(again)).toEqual(['beat.siren.again']);
    expect(sirenForNight(again)).toBe('verger');
  });

  it('no longer calls anything a scheduled test', () => {
    const all = JSON.stringify([fr.siren, en.siren, fr.beat.siren, en.beat.siren]);
    expect(all).not.toMatch(/Essai programmé|Essai de sirène|Scheduled test|Siren test/i);
    // Narration to Hugo says « tu »: nothing of the box says « vous ».
    expect(JSON.stringify([fr.siren, fr.beat.siren])).not.toMatch(/\b(vous|votre|vos)\b/i);
  });

  it('gives Hugo three lines, recorded, in both languages', () => {
    expect(fr.voice.vo_siren_noon).toBe('Midi. Mercredi. L’essai. Y a plus personne pour l’entendre, mais il est à l’heure.');
    expect(fr.voice.vo_siren_idea).toBe('Un cycle, personne ne se dérange. Trois, tout le monde rapplique au pied du machin. Tout le monde… Ça me donne une idée.');
    expect(fr.voice.vo_siren_call).toBe('Trois cycles. C’est pas l’essai, les gars.');
    const recorded: Record<string, unknown> = Object.values(import.meta.glob<Record<string, unknown>>('../public/assets/audio/manifest.json', { eager: true, import: 'default' }))[0] ?? {};
    for (const id of ['vo_siren_noon', 'vo_siren_idea', 'vo_siren_call'] as const) {
      expect(en.voice[id]).toBeTruthy();
      expect(recorded[id]).toMatchObject({ kind: 'voice', file: `${id}.mp3` });
    }
  });
});

describe('the Mayor and the siren on night 7', () => {
  /** Night 7 run to the start of the wave the siren turns; her countdown to the next speech just after it. */
  const atCall = (yields: boolean, siren: 'portail' | null): { countdown: number; speaking: boolean } => {
    const { yard, seed } = newGame(12);
    const sim = new NightSim(BOSS_NIGHT.mayor, yard, seed, null, null, null, siren);
    sim.mayorYields = yields;
    const wave = sirenPackFor(BOSS_NIGHT.mayor)!.wave;
    for (let i = 0; i < 60 * 600; i++) {
      sim.step(STEP);
      const started = sim.drainEvents().some(event => event.type === 'wave' && event.index === wave);
      if (started) break;
      if (sim.outcome !== 'ongoing') throw new Error('the night ended before the call');
    }
    const mayor = sim.enemies.find(e => e.alive && e.type === 'mayor');
    if (!mayor?.boss) throw new Error('the Mayor is not in the yard as it sounds');
    return { countdown: mayor.boss.ability, speaking: mayor.boss.phase === 'speech' };
  };

  it('is built and left off: she speaks through it, because letting it pass costs the house', () => {
    expect(BOSS.mayor.yieldsToSiren).toBe(false);
    const through = atCall(BOSS.mayor.yieldsToSiren, 'portail');
    expect(through).toEqual(atCall(false, null));
  });

  it('would hold her next speech back a full interval, and never ends one she has begun', () => {
    const yielding = atCall(true, 'portail');
    const through = atCall(false, 'portail');
    expect(yielding.speaking).toBe(through.speaking);
    // The wave's own tick has already run off the interval she was given.
    if (!yielding.speaking) {
      expect(yielding.countdown).toBeCloseTo(BOSS.mayor.speechEvery, 1);
      expect(through.countdown).toBeLessThan(yielding.countdown);
    }
    expect(atCall(true, null)).toEqual(atCall(false, null));
  });
});

describe('a day taken again from its morning', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('gives the box back as it was that morning: on the desk, untouched, its battery in the stock', () => {
    const kept = new Map<string, string>();
    vi.stubGlobal('sessionStorage', { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value) });
    const morning = withBox(2);
    rememberDaybreak(morning);
    const evening = armSiren(set(straySiren(morning, 'test')));
    rememberDaybreak(evening);
    const back = daybreakOf({ ...evening, phase: 'lost', lastNight: { night: 2 } as GameState['lastNight'] });
    if (!back) throw new Error('the morning was not kept');
    expect(sirenStage(back)).toBe('desk');
    expect(sirenPole(back)).toBeNull();
    expect(sirenStrayed(back, 'test')).toBe(false);
    expect(back.inventory.battery).toBe(morning.inventory.battery);
    expect(back.hoursLeft).toBe(morning.hoursLeft);
  });
});
