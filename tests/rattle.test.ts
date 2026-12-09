import { beforeEach, describe, expect, it, vi } from 'vitest';
import { beatOf, beatSeen, beatSteps, keepBeatsSeen, RATTLE_BEAT, RATTLE_LOW_BEAT, textAt, withBeatSeen } from '../src/core/beats';
import { NIGHT_LEAD_IN, planForNight } from '../src/core/data/waves';
import { DAY_HOURS } from '../src/core/data/locations';
import { concludeNight, newGame, startNextDay, startNight } from '../src/core/game';
import { onDriveway } from '../src/core/driveway';
import { isBuildable, isStaticBlocked } from '../src/core/map';
import { NightSim, type SimEvent } from '../src/core/night';
import { failingCameraKnown, noteFailingCamera, ORCHARD, outageFor } from '../src/core/orchard';
import {
  canRigRattle, fallsAtDusk, pokeTins, RATTLE, RATTLE_HOURS, rangForNobody, rattleDawn, rattleForNight, rattleIdea, rattleNight, rattlePageClear,
  rigRattle, ringCaption, TIN_STAKE, tinsBack, tinsCall, tinsOnStake, unrigRattle, wireCrossing, wireForNight, wireOffered, wireRang, withRattleNight,
  type RattleWire,
} from '../src/core/rattle';
import { deserialize, serialize } from '../src/core/save';
import type { GameState, NightReport, SectorId, WireHeight } from '../src/core/types';
import { SECTOR_IDS } from '../src/core/types';
import { en } from '../src/i18n/en';
import { fr } from '../src/i18n/fr';
import { tinPoint } from '../src/render/moon-yard';
import { cameraView } from '../src/render/projection';
import { drawRattle, drawTinStake, hitsTinStake, rattleMotion, tinStakeRect } from '../src/render/rattle';
import { daybreakOf, rememberDaybreak } from '../src/scenes/day-retry';
import { discoveredEvidence } from '../src/scenes/scene-evidence';
import { daylightOfDays, gateYard, layout, yardBy } from './operator';

vi.mock('../src/engine/assets', () => ({ sprite: (key: string) => ({ img: key, w: 60, h: 144 }) }));
vi.mock('../src/render/shadows', () => ({ castShadow: vi.fn() }));

const on = (day: number, state: GameState = newGame(42)): GameState =>
  ({ ...state, day, phase: 'day', where: 'home', outing: null, encounter: null, hoursLeft: DAY_HOURS });
/** Day 2, the orchard screen seen to jump, a hand put on the tins. */
const withIdea = (state: GameState = on(ORCHARD.night)): GameState => pokeTins(noteFailingCamera(state)).state;
const strung = (sector: SectorId, height: WireHeight): GameState => rigRattle(withIdea(), sector, height)!;

/**
 * Night 2 with a wire, run to its dawn or to `until` seconds. Nobody is at the desk, so the house is given walls
 * that outlast the gate crowd: what is measured here is who crosses which hedge, not the fight.
 */
function night(wire: RattleWire | null, until = Infinity, state: GameState = on(ORCHARD.night)) {
  const sim = new NightSim(state.day, { ...state.yard, houseHp: 1e6 }, state.seed, outageFor(state), null, null, null, wire);
  const events: SimEvent[] = [];
  while (sim.outcome === 'ongoing' && sim.time < Math.min(until, 400)) {
    sim.step(1 / 60);
    events.push(...sim.drainEvents());
  }
  const rattles = events.filter((event): event is Extract<SimEvent, { type: 'rattle' }> => event.type === 'rattle');
  return { sim, events, rattles };
}
/** The dawn after night 2 for `state` as its day ended, strung as the wire's night says it was. */
const dawn = (state: GameState, rattle?: NightReport['rattle']): GameState => {
  const evening = rattle ? rigRattle(state, rattle.sector, rattle.height)! : state;
  const report = new NightSim(ORCHARD.night, evening.yard, evening.seed).report();
  return { ...evening, phase: 'morning', lastNight: { ...report, survived: true, cameraLost: ORCHARD.sector, ...(rattle && { rattle }) }, flags: withRattleNight(evening.flags, rattle ? { rattle } : {}) };
};

describe('the tins on their stake by the wagon', () => {
  it('stand where night 6 strikes them, off the track the wagon reverses along', () => {
    expect(tinPoint).toBe(TIN_STAKE);
    expect(TIN_STAKE).toEqual({ x: 18.26, y: 13.85 });
    // Drawn, not scenery: nothing walks round it, the wagon does not reach it, and no rule of the yard moved for it.
    const cell = { x: Math.floor(TIN_STAKE.x), y: Math.floor(TIN_STAKE.y) };
    expect(cell).toEqual({ x: 18, y: 13 });
    expect(isBuildable(cell.x, cell.y)).toBe(true);
    expect(isStaticBlocked(cell.x, cell.y)).toBe(false);
    expect(onDriveway(cell.x, cell.y)).toBe(false);
  });

  it('are there every day and night but the ones they spend on a hedge', () => {
    for (let day = 1; day <= 7; day++) expect(tinsOnStake(on(day))).toBe(true);
    const wired = strung('verger', 'knee');
    expect(tinsOnStake(wired)).toBe(false);
    const atNight: GameState = { ...wired, phase: 'night' };
    expect(tinsOnStake(atNight)).toBe(false);
    expect(tinsOnStake(on(3, { ...wired, orchard: 'spared' }))).toBe(true);
  });

  it('ring for nothing on any day, and give the idea only once the orchard screen was seen to jump', () => {
    for (const day of [1, 3, 6]) expect(pokeTins(on(day))).toEqual({ state: on(day), idea: false });
    // Day 2, the fold of the Tonight card never opened: a reversing radar and nothing more.
    expect(pokeTins(on(2)).idea).toBe(false);
    const seen = noteFailingCamera(on(2));
    expect(failingCameraKnown(seen)).toBe(true);
    const poked = pokeTins(seen);
    expect(poked.idea).toBe(true);
    expect(rattleIdea(poked.state)).toBe(true);
    // Once a run: the second touch only rings, and the save keeps the idea.
    expect(pokeTins(poked.state)).toEqual({ state: poked.state, idea: false });
    expect(rattleIdea(deserialize(serialize(poked.state))!)).toBe(true);
  });

  it('stir by themselves from the moment the screen was seen until a hand is put on them', () => {
    expect(tinsCall(on(1))).toBe(false);
    expect(tinsCall(on(2))).toBe(false);
    const seen = noteFailingCamera(on(2));
    expect(tinsCall(seen)).toBe(true);
    expect(tinsCall(pokeTins(seen).state)).toBe(false);
    expect(tinsCall({ ...seen, orchard: 'cut' })).toBe(false);
  });

  it('are his tins again once the week has used them on a hedge', () => {
    expect(tinsBack(on(1))).toBe(false);
    const wired = strung('verger', 'knee');
    expect(tinsBack(wired)).toBe(false);
    expect(tinsBack(on(3, { ...wired, orchard: 'spared' }))).toBe(true);
    expect(tinsBack(on(7, { ...wired, orchard: 'maimed' }))).toBe(true);
    // The idea alone never took them off their stake.
    expect(tinsBack(on(4, { ...withIdea(), orchard: 'spared' }))).toBe(false);
  });
});

describe('the wire, by day', () => {
  it('is offered on the day of the outage only, to whoever had the idea', () => {
    expect(wireOffered(on(2))).toBe(false);
    expect(wireOffered(noteFailingCamera(on(2)))).toBe(false);
    expect(wireOffered(withIdea())).toBe(true);
    // Four screens work again: nothing is left to listen for, and nothing offers the wire.
    expect(wireOffered(on(3, { ...withIdea(), orchard: 'spared' }))).toBe(false);
    expect(canRigRattle(on(3, { ...withIdea(), orchard: 'spared' }))).toBe(false);
  });

  it('goes across any of the four hedges at either height, for one wire and a quarter of an hour', () => {
    const idea = withIdea();
    expect(rigRattle(on(2), 'verger', 'knee')).toBeNull();
    for (const sector of SECTOR_IDS) {
      for (const height of ['low', 'knee'] as const) {
        const rigged = rigRattle(idea, sector, height)!;
        expect(wireForNight(rigged)).toEqual({ sector, height });
        expect(rattleForNight(rigged)).toBe(sector);
        expect(rigged.hoursLeft).toBe(idea.hoursLeft - RATTLE_HOURS);
        expect(rigged.inventory.wire).toBe(idea.inventory.wire - 1);
      }
    }
  });

  it('is refused without the wire, without the quarter of an hour, away from home, and twice', () => {
    const idea = withIdea();
    expect(rigRattle({ ...idea, hoursLeft: 0.2 }, 'verger', 'knee')).toBeNull();
    expect(rigRattle({ ...idea, where: 'garage' }, 'verger', 'knee')).toBeNull();
    expect(rigRattle({ ...idea, inventory: { ...idea.inventory, wire: 0 } }, 'verger', 'knee')).toBeNull();
    const rigged = rigRattle(idea, 'verger', 'knee')!;
    expect(rigRattle(rigged, 'portail', 'knee')).toBeNull();
  });

  it('gives everything back when unhooked before dark, and can be strung again elsewhere', () => {
    const idea = withIdea();
    const rigged = rigRattle(idea, 'portail', 'low')!;
    const back = unrigRattle(rigged)!;
    expect(back.inventory).toEqual(idea.inventory);
    expect(back.hoursLeft).toBe(idea.hoursLeft);
    expect(wireForNight(back)).toBeNull();
    expect(tinsOnStake(back)).toBe(true);
    expect(rattleIdea(back)).toBe(true);
    expect(wireForNight(rigRattle(back, 'verger', 'knee')!)).toEqual({ sector: 'verger', height: 'knee' });
    expect(unrigRattle(idea)).toBeNull();
    expect(unrigRattle({ ...rigged, phase: 'night' })).toBeNull();
  });

  it('lasts one night, and the save keeps hedge and height', () => {
    const rigged = strung('verger', 'low');
    const evening = startNight(rigged);
    if (!evening.ok) throw new Error('The night could not start');
    expect(wireForNight(deserialize(serialize(evening.value))!)).toEqual({ sector: 'verger', height: 'low' });
    expect(wireForNight({ ...rigged, day: 3 })).toBeNull();
  });

  it('reads a wire strung before the height was a choice as knee height', () => {
    const old = { ...on(2), flags: { 'rattle:night': 2, 'rattle:sector': 4 } };
    expect(wireForNight(deserialize(serialize(old))!)).toEqual({ sector: 'verger', height: 'knee' });
  });

  it('comes back on its stake when the day is taken again from its morning', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('sessionStorage', { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => void store.set(key, value) });
    const morning = on(2);
    rememberDaybreak(morning);
    // The idea costs no daylight: the day kept is the one that has it. The wire costs a quarter of an hour: it is not kept.
    const idea = withIdea(morning);
    rememberDaybreak(idea);
    const rigged = rigRattle(idea, 'verger', 'low')!;
    rememberDaybreak(rigged);
    const report = new NightSim(2, rigged.yard, rigged.seed).report();
    const again = daybreakOf({ ...rigged, phase: 'lost', lastNight: { ...report, survived: false } })!;
    expect(wireForNight(again)).toBeNull();
    expect(tinsOnStake(again)).toBe(true);
    expect(again.inventory.wire).toBe(morning.inventory.wire);
    expect(again.hoursLeft).toBe(morning.hoursLeft);
    expect(canRigRattle(again)).toBe(true);
    vi.unstubAllGlobals();
  });
});

describe('the wire, by night', () => {
  it('rings for someone who walks and is taken along by anything else', () => {
    expect(wireCrossing('shambler')).toBe('ring');
    for (const type of ['runner', 'dog', 'deer', 'boar', 'brute', 'mower'] as const) expect(wireCrossing(type)).toBe('tear');
  });

  it('rings at every crossing at the orchard, at knee height: twelve in the night, five of them on the picture', () => {
    const { sim, events, rattles } = night({ sector: 'verger', height: 'knee' });
    const crossings = planForNight(2).waves.flatMap(wave => wave.groups).filter(group => group.sector === 'verger');
    expect(crossings.every(group => group.type === 'shambler')).toBe(true);
    const total = crossings.reduce((sum, group) => sum + group.count, 0);
    expect(total).toBe(12);
    expect(rattles.map(event => event.kind)).toEqual(Array(total).fill('ring'));
    expect(rattles.map(event => event.count)).toEqual(Array.from({ length: total }, (_, i) => i + 1));
    // Every ring goes with an entry by that hedge, in the same instant.
    for (const [i, event] of events.entries()) {
      if (event.type === 'rattle') expect(events[i + 1]).toMatchObject({ type: 'spawn', sector: 'verger' });
    }
    const lost = events.findIndex(event => event.type === 'camera_lost');
    const before = events.slice(0, lost).filter(event => event.type === 'rattle').length;
    expect(before).toBe(5);
    expect(sim.report().rattle).toEqual({ sector: 'verger', height: 'knee', rings: 12, seen: 5, fate: 'held' });
  });

  it('first rings in the first wave, with the camera still alive and the gate barely busy', () => {
    const { sim, rattles, events } = night({ sector: 'verger', height: 'knee' }, NIGHT_LEAD_IN + 5);
    expect(rattles).toEqual([{ type: 'rattle', sector: 'verger', kind: 'ring', count: 1 }]);
    expect(sim.rattleAt).toBeCloseTo(NIGHT_LEAD_IN + 4, 1);
    expect(sim.cameraLost).toBeNull();
    expect(events.filter(event => event.type === 'wave')).toHaveLength(1);
  });

  it('rings once at nightfall for nobody when strung at the ankle at the orchard, and never again', () => {
    expect(fallsAtDusk({ sector: 'verger', height: 'low' }, outageFor(on(2)))).toBe(true);
    const { sim, rattles, events } = night({ sector: 'verger', height: 'low' });
    expect(rattles).toEqual([{ type: 'rattle', sector: 'verger', kind: 'nobody', count: 1 }]);
    // In the quiet at dusk: nobody has come yet, and the first wave is still to set out.
    expect(RATTLE.duskRing).toBeLessThan(NIGHT_LEAD_IN);
    expect(events.findIndex(event => event.type === 'rattle')).toBeLessThan(events.findIndex(event => event.type === 'wave'));
    expect(sim.report().rattle).toEqual({ sector: 'verger', height: 'low', rings: 1, seen: 1, fate: 'low' });
  });

  it('works at ankle height anywhere else: they drag their feet, and only the orchard has something small under its hedge', () => {
    for (const sector of ['portail', 'grange', 'arriere'] as const) expect(fallsAtDusk({ sector, height: 'low' }, outageFor(on(2)))).toBe(false);
    expect(fallsAtDusk({ sector: 'verger', height: 'knee' }, outageFor(on(2)))).toBe(false);
    expect(fallsAtDusk({ sector: 'verger', height: 'low' }, null)).toBe(false);
    expect(fallsAtDusk(null, outageFor(on(2)))).toBe(false);
    const low = night({ sector: 'portail', height: 'low' }).sim.report().rattle;
    const knee = night({ sector: 'portail', height: 'knee' }).sim.report().rattle;
    expect(low).toEqual({ ...knee, height: 'low' });
  });

  it('rings six times at the gate for people on the picture, then goes with the first runner', () => {
    const { sim, rattles } = night({ sector: 'portail', height: 'knee' });
    expect(rattles.map(event => event.kind)).toEqual(['ring', 'ring', 'ring', 'ring', 'ring', 'ring', 'torn']);
    expect(sim.report().rattle).toEqual({ sector: 'portail', height: 'knee', rings: 6, seen: 6, fate: 'torn' });
  });

  it('goes with the first to cross at the barn, who runs, without a ring', () => {
    const { sim, rattles } = night({ sector: 'grange', height: 'knee' });
    expect(rattles).toEqual([{ type: 'rattle', sector: 'grange', kind: 'torn', count: 0 }]);
    expect(sim.report().rattle).toMatchObject({ rings: 0, fate: 'torn' });
  });

  it('rings six times at the back in the second wave and goes in the third', () => {
    const { sim, rattles, events } = night({ sector: 'arriere', height: 'knee' });
    expect(rattles.map(event => event.kind)).toEqual(['ring', 'ring', 'ring', 'ring', 'ring', 'ring', 'torn']);
    const waves = events.flatMap((event, i) => (event.type === 'wave' ? [i] : []));
    const torn = events.findIndex(event => event.type === 'rattle' && event.kind === 'torn');
    expect(torn).toBeGreaterThan(waves[2]!);
    expect(events.findIndex(event => event.type === 'rattle')).toBeGreaterThan(waves[1]!);
    expect(sim.report().rattle).toMatchObject({ rings: 6, seen: 6, fate: 'torn' });
  });

  it('can ring in the very step the camera goes, the ring first: the night itself says the camera is dark', () => {
    const state = on(2);
    const sim = new NightSim(2, { ...state.yard, houseHp: 1e6 }, state.seed, outageFor(state), null, null, null, { sector: 'arriere', height: 'knee' });
    let step: SimEvent[] = [];
    while (!step.some(event => event.type === 'camera_lost')) {
      sim.step(1 / 60);
      step = sim.drainEvents();
    }
    const kinds = step.map(event => event.type);
    expect(kinds.indexOf('rattle')).toBeGreaterThanOrEqual(0);
    expect(kinds.indexOf('rattle')).toBeLessThan(kinds.indexOf('camera_lost'));
    expect(rattlePageClear({ sinceLost: sim.cameraLostFor, untilLost: sim.cameraLossIn, detectorPage: false })).toBe(false);
  });

  it('says nothing of a night without a wire, and changes nothing of the fight', () => {
    const plain = night(null);
    expect(plain.rattles).toEqual([]);
    expect(plain.sim.report().rattle).toBeUndefined();
    const wired = night({ sector: 'verger', height: 'knee' });
    const { rattle: _rattle, ...report } = wired.sim.report();
    expect(report).toEqual(plain.sim.report());
    expect(wired.events.filter(event => event.type !== 'rattle')).toEqual(plain.events);
  });

  it('tells how long the failing camera still has, once its wave has set out', () => {
    const state = on(2);
    const sim = new NightSim(2, state.yard, state.seed, outageFor(state));
    expect(sim.cameraLossIn).toBeNull();
    while (sim.waveIndex < ORCHARD.wave) sim.step(1 / 60);
    expect(sim.cameraLossIn).toBeCloseTo(ORCHARD.outageDelay, 1);
    expect(sim.cameraLostFor).toBeNull();
    while (sim.cameraLost === null) sim.step(1 / 60);
    expect(sim.cameraLossIn).toBeNull();
    // Known from the very step it went: a ring of that step must not find the moment free for its page.
    expect(sim.cameraLostFor).toBe(0);
    sim.step(1 / 60);
    expect(sim.cameraLostFor).toBeCloseTo(1 / 60);
  });

  it('writes a ring three ways in turn, the plain one first', () => {
    expect([1, 2, 3, 4, 5, 6, 12].map(ringCaption)).toEqual([0, 1, 2, 0, 1, 2, 2]);
    expect(fr.rattle.heard).toHaveLength(3);
    expect(en.rattle.heard).toHaveLength(3);
    for (const words of [...fr.rattle.heard, ...en.rattle.heard]) expect(words).toContain('{sector}');
    expect(fr.rattle.heard[0]).toBe('Un bruit de ferraille près de la haie · {sector}.');
  });
});

describe('the page on the wire', () => {
  it('is one page with the limit under it, named for the hedge by the night', () => {
    expect(beatOf('rattle')).toBe(RATTLE_BEAT);
    expect(beatOf('rattle.low')).toBe(RATTLE_LOW_BEAT);
    expect(RATTLE_BEAT.full).toEqual([{ title: 'beat.rattle.title', camera: true, text: 'beat.rattle.ring', more: [{ text: 'beat.rattle.limit' }] }]);
    expect(RATTLE_LOW_BEAT.full).toEqual([{ title: 'beat.rattle.title', camera: true, text: 'beat.rattle.nobody', more: [{ text: 'beat.rattle.low' }] }]);
    expect(fr.beat.rattle.ring).toMatch(/^\{sector\}\. /);
    expect(en.beat.rattle.ring).toMatch(/^\{sector\}\. /);
    expect(fr.beat.rattle.nobody).not.toContain('{');
    for (const beat of [RATTLE_BEAT, RATTLE_LOW_BEAT]) {
      for (const step of beat.full) {
        for (const path of [step.title, step.text, ...(step.more ?? []).map(line => line.text)]) {
          expect(textAt(fr, path!), `${path} (fr)`).toBeTruthy();
          expect(textAt(en, path!), `${path} (en)`).toBeTruthy();
        }
      }
    }
  });

  it('is read once a run, each of the two on its own, and not on a night played again', () => {
    const state = on(2);
    expect(beatSteps(state, 'rattle')).toHaveLength(1);
    const seen = withBeatSeen(state, 'rattle.low');
    expect(beatSteps(seen, 'rattle.low')).toEqual([]);
    // A day taken again after the wire lay in the grass can still earn the page of a wire that holds.
    expect(beatSteps(seen, 'rattle')).toHaveLength(1);
    const lost = withBeatSeen(seen, 'rattle');
    const evening = keepBeatsSeen(state, lost);
    expect(beatSeen(evening, 'rattle')).toBe(true);
    expect(beatSteps(evening, 'rattle')).toEqual([]);
  });

  it('keeps clear of the camera going dark, and of the detector’s page before it', () => {
    const quiet = { sinceLost: null, untilLost: null, detectorPage: false };
    expect(rattlePageClear(quiet)).toBe(true);
    // The first wave at the orchard: nothing is known of the outage yet, detector or not.
    expect(rattlePageClear({ ...quiet, detectorPage: true })).toBe(true);
    // The back hedge first rings as the outage wave sets out, six seconds before the camera goes.
    expect(rattlePageClear({ sinceLost: null, untilLost: ORCHARD.outageDelay, detectorPage: true })).toBe(false);
    expect(rattlePageClear({ sinceLost: null, untilLost: ORCHARD.outageDelay, detectorPage: false })).toBe(true);
    // Just gone: Hugo's line, the banner or the detector's page has the moment.
    expect(rattlePageClear({ sinceLost: 0, untilLost: null, detectorPage: false })).toBe(false);
    expect(rattlePageClear({ sinceLost: RATTLE.pageClear - 0.1, untilLost: null, detectorPage: false })).toBe(false);
    expect(rattlePageClear({ sinceLost: RATTLE.pageClear, untilLost: null, detectorPage: false })).toBe(true);
    expect(ORCHARD.outageDelay).toBeLessThan(RATTLE.pageClear);
  });
});

describe('what the night leaves', () => {
  const held = { sector: 'verger', height: 'knee', rings: 12, seen: 5, fate: 'held' } as const;

  it('settles the wire with its night, and the save keeps it for the rest of the week', () => {
    const evening = startNight(strung('verger', 'knee'));
    if (!evening.ok) throw new Error('The night could not start');
    const state = evening.value;
    const sim = new NightSim(state.day, state.yard, state.seed, outageFor(state), null, null, null, wireForNight(state));
    while (sim.outcome === 'ongoing' && sim.time < 400) sim.step(1 / 60);
    const morning = concludeNight(state, sim);
    expect(morning.lastNight?.rattle).toEqual(sim.report().rattle);
    expect(rattleNight(morning)).toEqual(sim.report().rattle);
    const reloaded = deserialize(serialize(morning))!;
    expect(reloaded.lastNight?.rattle).toEqual(sim.report().rattle);
    expect(rattleNight(on(6, { ...reloaded, orchard: 'spared' }))).toEqual(sim.report().rattle);
    // A report tampered with or half written is dropped, not half trusted.
    const broken = JSON.parse(serialize(morning)) as { lastNight: { rattle: { fate: string } } };
    broken.lastNight.rattle.fate = 'gone';
    expect(deserialize(JSON.stringify(broken))!.lastNight?.rattle).toBeUndefined();
  });

  it('has one sheet per outcome at the dawn of day 3, and none without the idea', () => {
    const idea = withIdea();
    expect(rattleDawn(dawn(on(2)))).toBeNull();
    expect(rattleDawn(dawn(idea))).toEqual({ kind: 'unstrung' });
    expect(rattleDawn(dawn(idea, held))).toEqual({ kind: 'count', sector: 'verger', rings: 12, seen: 5 });
    expect(rattleDawn(dawn(idea, { ...held, fate: 'torn', rings: 3, seen: 3 }))).toEqual({ kind: 'torn', sector: 'verger', rings: 3 });
    expect(rattleDawn(dawn(idea, { sector: 'verger', height: 'low', rings: 1, seen: 1, fate: 'low' }))).toEqual({ kind: 'low', sector: 'verger' });
    expect(rattleDawn(dawn(idea, { sector: 'portail', height: 'knee', rings: 6, seen: 6, fate: 'torn' }))).toEqual({ kind: 'elsewhere', sector: 'portail', rings: 6 });
    expect(rattleDawn(dawn(idea, { sector: 'grange', height: 'low', rings: 0, seen: 0, fate: 'torn' }))).toEqual({ kind: 'silent', sector: 'grange' });
  });

  it('has its sheet that morning only, and only when a camera went', () => {
    const morning = dawn(withIdea(), held);
    expect(rattleDawn({ ...morning, phase: 'day' })).toBeNull();
    expect(rattleDawn({ ...morning, lastNight: { ...morning.lastNight!, cameraLost: null } })).toBeNull();
    expect(rattleDawn({ ...morning, lastNight: { ...morning.lastNight!, night: 3 } })).toBeNull();
    const day3 = startNextDay({ ...morning, orchard: 'spared' });
    expect(day3.day).toBe(3);
    expect(rattleDawn(day3)).toBeNull();
    expect(tinsBack(day3)).toBe(true);
  });

  it('writes every sheet in both languages, and counts in the two it counts in', () => {
    for (const table of [fr, en]) {
      for (const kind of ['count', 'torn', 'elsewhere', 'silent', 'low', 'unstrung'] as const) expect(table.rattle.dawn[kind]).toBeTruthy();
      expect(table.rattle.dawn.count).toContain('{n}');
      expect(table.rattle.dawn.count).toContain('{seen}');
      expect(table.rattle.dawn.silent).not.toContain('{n}');
    }
    expect(fr.rattle.dawn.title).toBe('À la haie');
  });

  it('puts the two figures in the notebook, and ties the low wire to the rabbit only after him', () => {
    const counted = { ...dawn(withIdea(), held), flags: { ...dawn(withIdea(), held).flags, 'epic.found.rattleCount': 1 } };
    const page = discoveredEvidence(counted).find(found => found.id === 'rattleCount');
    expect(page).toMatchObject({ page: 'orchard' });
    expect(page!.text).toMatch(/12/);
    expect(page!.text).toMatch(/5/);
    expect(page!.text).not.toContain('{');
    const low = dawn(withIdea(), { sector: 'verger', height: 'low', rings: 1, seen: 1, fate: 'low' });
    expect(rangForNobody(low)).toBe(true);
    expect(rangForNobody(dawn(withIdea(), held))).toBe(false);
    expect(rangForNobody(on(3))).toBe(false);
  });

  it('makes the tins of night 6 his own when they rang on the night of the orchard, and only then', () => {
    expect(wireRang(on(6))).toBe(false);
    expect(wireRang(on(6, dawn(withIdea())))).toBe(false);
    expect(wireRang(on(6, dawn(withIdea(), { sector: 'grange', height: 'knee', rings: 0, seen: 0, fate: 'torn' })))).toBe(false);
    expect(wireRang(on(6, dawn(withIdea(), held)))).toBe(true);
    // A wire strung before the count was kept: night 6 reads as it always did.
    expect(wireRang({ ...on(6), flags: { 'rattle:night': 2, 'rattle:sector': 4 } })).toBe(false);
    const struck = (state: GameState) => discoveredEvidence({ ...state, flags: { ...state.flags, 'epic.found.cubMetal': 1 } }).find(found => found.id === 'cubMetal')!.text;
    expect(struck(on(6))).toMatch(/la boîte près du break|the tin by the wagon/);
    expect(struck(on(6, dawn(withIdea(), held)))).toMatch(/mes boîtes|my tins/);
  });
});

describe('what is written', () => {
  it('speaks to Hugo as « tu » in the panel, the page and the sheets, and never says « grelots »', () => {
    const { forecast: _forecast, ...panel } = fr.rattle;
    const all = JSON.stringify([panel, fr.beat.rattle]);
    expect(all).not.toMatch(/\b(vous|votre|vos)\b/i);
    expect(all).not.toMatch(/grelot/i);
    expect(fr.rattle.panel).toMatch(/\bta main\b/);
    // Narration never names them, and nothing names what goes under the hedge before the orchard does.
    expect(JSON.stringify([fr.rattle, fr.beat.rattle, en.rattle, en.beat.rattle])).not.toMatch(/zombie|lapin|rabbit/i);
  });

  it('reads each hedge by the number Hugo gives its camera, and only the orchard’s has the clue of the height', () => {
    expect(SECTOR_IDS.map(sector => fr.rattle.hedge[sector].split('.')[0])).toEqual(['La une', 'La deux', 'La trois', 'La quatre']);
    expect(SECTOR_IDS.map(sector => en.rattle.hedge[sector].split('.')[0])).toEqual(['Number one', 'Number two', 'Number three', 'Number four']);
    expect(fr.rattle.hedge.verger).toMatch(/coulée/);
    for (const sector of ['portail', 'grange', 'arriere'] as const) expect(fr.rattle.hedge[sector]).not.toMatch(/coulée|pommes/);
  });

  it('carries the announcement in the fold of the Tonight card, with no « tu » and no « vous » of its own', () => {
    expect(fr.rattle.flicker).toBe('Deux fois avant l’aube, l’image de la quatre a décroché. Une seconde de neige, puis le verger, comme si de rien n’était.');
    expect(fr.rattle.flicker).not.toMatch(/\b(vous|votre|vos|tu|ton|ta|tes|toi)\b/i);
    expect(en.rattle.flicker).toBeTruthy();
  });

  it('gives Hugo one recorded line, the idea, in both languages', () => {
    expect(fr.voice.vo_rattle_idea).toBe('Mon radar de recul. Ça sonne quand je vois pas derrière. Et la quatre qui voit plus grand-chose… Ça me donne une idée.');
    expect(en.voice.vo_rattle_idea).toBeTruthy();
    const recorded: Record<string, unknown> = Object.values(import.meta.glob<Record<string, unknown>>('../public/assets/audio/manifest.json', { eager: true, import: 'default' }))[0] ?? {};
    expect(recorded.vo_rattle_idea).toMatchObject({ kind: 'voice', file: 'vo_rattle_idea.mp3' });
  });
});

describe('the drawing', () => {
  const context = () => ({
    save: vi.fn(), restore: vi.fn(), beginPath: vi.fn(), stroke: vi.fn(), fill: vi.fn(), drawImage: vi.fn(), ellipse: vi.fn(),
    scale: vi.fn(), translate: vi.fn<(x: number, y: number) => void>(), rotate: vi.fn<(a: number) => void>(),
    moveTo: vi.fn<(x: number, y: number) => void>(), lineTo: vi.fn(),
    quadraticCurveTo: vi.fn<(cx: number, cy: number, x: number, y: number) => void>(),
  });
  const draw = (visual: Parameters<typeof drawRattle>[2], time = .27, camera: SectorId = 'portail') => {
    const ctx = context();
    drawRattle(ctx as unknown as CanvasRenderingContext2D, cameraView(camera, { x: 40, y: 10, w: 640, h: 480 }, 1.22), visual, time);
    return ctx;
  };
  beforeEach(() => vi.clearAllMocks());

  it('keeps the tins tied to the wire before and after a ring in both yard views', () => {
    for (const struckAt of [null, 0]) {
      const tilt: number[] = [];
      for (const camera of ['portail', 'arriere'] as const) {
        const ctx = draw({ sector: 'grange', struckAt }, .27, camera);
        expect(ctx.drawImage.mock.calls.map(call => call[0])).toEqual(['rattle_stake', 'rattle_stake', 'rattle_tins']);
        const [, startY] = ctx.moveTo.mock.calls[0]!;
        const [, controlY, endX, endY] = ctx.quadraticCurveTo.mock.calls[0]!;
        const [tieX, tieY] = ctx.translate.mock.calls[1]!;
        const t = tieX / endX;
        expect(t).toBeGreaterThan(0);
        expect(t).toBeLessThan(1);
        expect(tieY).toBeCloseTo((1 - t) ** 2 * startY + 2 * (1 - t) * t * controlY + t ** 2 * endY);
        tilt.push(ctx.rotate.mock.calls[0]![0]);
      }
      expect(tilt[0]! + tilt[1]!).toBeCloseTo(0);
    }
  });

  it('pulls the wire at a crossing and draws it taut again for the next one', () => {
    const taut = rattleMotion(-1, false);
    expect(taut).toEqual({ slack: 0, angle: 0, width: 1 });
    expect(rattleMotion(0, false)).toEqual(taut);
    const pull = rattleMotion(.08, false);
    expect(pull.slack).toBeGreaterThan(0);
    expect(pull.width).toBeLessThan(1);
    expect(rattleMotion(3, false)).toEqual(taut);
    // Without motion: a held pose while it rings, then the same end.
    expect(rattleMotion(.5, true).slack).toBeGreaterThan(0);
    expect(rattleMotion(3, true)).toEqual(taut);
  });

  it('leaves a wire that will not ring again where it fell, with either motion preference', () => {
    expect(rattleMotion(1.3, false, true)).toEqual(rattleMotion(0, true, true));
    expect(rattleMotion(30, false, true)).toMatchObject({ slack: 6, angle: .22, width: 1 });
  });

  it('ties the wire a hand above the grass at ankle height, and lays it on the ground once it is down', () => {
    const knee = draw({ sector: 'verger', struckAt: null, height: 'knee' }).moveTo.mock.calls[0]![1];
    const low = draw({ sector: 'verger', struckAt: null, height: 'low' }).moveTo.mock.calls[0]![1];
    expect(knee).toBeLessThan(low);
    expect(low).toBeLessThan(0);
    const fallen = draw({ sector: 'verger', struckAt: null, height: 'low', fate: 'low' });
    expect(fallen.moveTo.mock.calls[0]![1]).toBeCloseTo(0);
    expect(fallen.drawImage.mock.calls.map(call => call[0])).toEqual(['rattle_stake', 'rattle_stake', 'rattle_tins']);
    // Taken along: the second stake is drawn pulled over, in a frame of its own.
    const torn = draw({ sector: 'portail', struckAt: null, fate: 'torn' });
    expect(torn.save).toHaveBeenCalledTimes(2);
    expect(torn.drawImage.mock.calls.map(call => call[0])).toEqual(['rattle_stake', 'rattle_stake', 'rattle_tins']);
  });

  it('draws the stake by the wagon the same in the yard and on night 6, and lets the pointer find it', () => {
    for (const camera of ['portail', 'arriere'] as const) {
      const view = cameraView(camera, { x: 40, y: 10, w: 640, h: 480 }, 1.22);
      const ctx = context();
      drawTinStake(ctx as unknown as CanvasRenderingContext2D, view, 2);
      expect(ctx.drawImage.mock.calls.map(call => call[0])).toEqual(['rattle_stake', 'rattle_tins']);
      // At rest the tins hang straight; struck, they swing.
      expect(ctx.rotate.mock.calls[0]![0]).toBe(0);
      const struck = context();
      drawTinStake(struck as unknown as CanvasRenderingContext2D, view, .1);
      expect(struck.rotate.mock.calls[0]![0]).not.toBe(0);
      const rect = tinStakeRect(view);
      expect(hitsTinStake(view, rect.x + rect.width / 2, rect.y + rect.height / 2)).toBe(true);
      expect(hitsTinStake(view, rect.x - 4, rect.y + rect.height / 2)).toBe(false);
      expect(hitsTinStake(view, rect.x + rect.width / 2, rect.y + rect.height / 2, () => false)).toBe(false);
    }
  });
});

describe('the yards the balance tool plays', () => {
  it('never build on the cell the stake stands on: nothing measured is drawn over it', () => {
    const cell = { x: Math.floor(TIN_STAKE.x), y: Math.floor(TIN_STAKE.y) };
    const onStake = (state: GameState) => state.yard.devices.some(device => device.x === cell.x && device.y === cell.y);
    for (const tier of [0, 1, 2, 3, 4, 5, 6] as const) expect(onStake(layout(newGame(11), tier))).toBe(false);
    for (const arms of [1, 2] as const) {
      for (const seed of [11, 22, 33]) {
        for (let n = 1; n <= 7; n++) expect(onStake(yardBy(newGame(seed), daylightOfDays(arms, 7), n).state)).toBe(false);
      }
    }
    expect(onStake(gateYard(newGame(11), 10))).toBe(false);
  });
});
