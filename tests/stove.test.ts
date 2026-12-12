import { afterEach, describe, expect, it, vi } from 'vitest';
import { COMBAT } from '../src/core/data/devices';
import { epicFlag, markEpic } from '../src/core/epics';
import { fallenHouseOf } from '../src/core/finale';
import { LOCATIONS } from '../src/core/data/locations';
import { newGame, travelTo } from '../src/core/game';
import { DOORSTEP_GLARE_CELLS, DOORSTEP_SPIT_CELLS, FLAME_BURST_DAMAGE, FLAME_DAZZLE_SECONDS, NightSim } from '../src/core/night';
import { ENEMIES } from '../src/core/data/enemies';
import { daybreakOf, rememberDaybreak } from '../src/scenes/day-retry';
import { deserialize, serialize } from '../src/core/save';
import { camperWarning, firstBurn, spareOffered, stoveReady, tradeSpare, canReserveStove, canRig, canStray, hasDaylight, RIG_HOURS, RIG_TOTAL_HOURS, rigDone, stray, strayed, strayHours, WRONG_TURNS, wrongTurnHours, type RigStep, type WrongTurn, carryStoveOut, fireStove, hasStoveIdea, keyDeadline, keyFumble, keySway, keyTolerance, kitchenStage, kitchenView, reserveStove, rig, RIG_STEPS, stoveEcho, stoveReserved } from '../src/core/stove';
import { GATE_CROWD, planForNight } from '../src/core/data/waves';
import { PORCH_BURST_SECONDS, PORCH_RESIDUE_SECONDS, porchLights } from '../src/render/porch-flame';
import { cameraView, project } from '../src/render/projection';
import { ENTRIES, sectorOf } from '../src/core/map';
import { DOOR_OUTWARD } from '../src/house-layout';
import type { GameState } from '../src/core/types';
import { nightKitchenPicture } from '../src/core/pictures';

const STEP = 1 / 60;
const on = (day: number, state: GameState = newGame(21)): GameState => ({ ...state, day, phase: 'day', where: 'home' });

describe('the kitchen at the refuge', () => {
  it('keeps the stove in the picture all through day 2, reserved or not', () => {
    expect(kitchenView(on(2))).toBe('usual');
    expect(kitchenView(reserveStove(on(2)))).toBe('reserved');
  });

  it('shows the cold kitchen on day 3 only when the stove went out on the doorstep', () => {
    const reserved = reserveStove(on(2));
    expect(kitchenView(on(3, reserved))).toBe('waiting');
    expect(kitchenView(on(3, carryStoveOut(reserved)))).toBe('cold');
  });

  it('keeps the kitchen accessible while the village gathers', () => {
    expect(kitchenView(on(3))).toBe('usual');
    expect(kitchenView(on(4, carryStoveOut(reserveStove(on(2)))))).toBe('cold');
  });

  it('keeps the cold kitchen of a save made before the trip was recorded', () => {
    const old = deserialize(serialize(markEpic(on(3), 'stove')))!;
    expect(kitchenView(old)).toBe('cold');
  });

  it('settles the trip with its night: a reloaded night 2 has the stove back by the door', () => {
    const out: GameState = { ...carryStoveOut(reserveStove(on(2))), phase: 'night' };
    const reloaded = deserialize(serialize(out))!;
    expect(epicFlag(reloaded, 'stoveCarried')).toBe(0);
    expect(kitchenView(reloaded)).toBe('reserved');
    const dawn = deserialize(serialize({ ...out, phase: 'morning' }))!;
    expect(kitchenView({ ...dawn, day: 3, phase: 'day' })).toBe('cold');
  });
});

describe('the kitchen taken apart for the lance', () => {
  const idea = markEpic(on(2), 'menu');
  const built = RIG_STEPS.reduce((state, step) => rig(state, step), idea);

  it('gives the kitchen nothing to take apart before the two papers of the snack', () => {
    expect(hasStoveIdea(on(2))).toBe(false);
    expect(rig(on(2), 'pull')).toEqual(on(2));
    expect(kitchenStage(on(2))).toBe('untouched');
    expect(canReserveStove(on(2))).toBe(false);
  });

  it('goes one gesture at a time, each of which changes the room', () => {
    expect(kitchenStage(idea)).toBe('untouched');
    const pulled = rig(idea, 'pull');
    expect(kitchenStage(pulled)).toBe('pulled');
    const bottle = rig(pulled, 'bottle');
    expect(kitchenStage(bottle)).toBe('bottle');
    const rod = rig(bottle, 'rod');
    expect(kitchenStage(rod)).toBe('bottle');
    const lance = rig(rod, 'burner');
    expect(kitchenStage(lance)).toBe('lance');
    // The lance is on it, but the dial is not set: it does not go out yet.
    expect(canReserveStove(lance)).toBe(false);
    const set = rig(lance, 'dial');
    expect(kitchenStage(set)).toBe('lance');
    expect(canReserveStove(set)).toBe(true);
    expect(kitchenStage(reserveStove(set))).toBe('gone');
  });

  it('refuses a gesture out of order: no bottle on a stove still at its wall, no burner without the rod', () => {
    expect(canRig(idea, 'bottle')).toBe(false);
    expect(rig(idea, 'bottle')).toBe(idea);
    const bottle = rig(rig(idea, 'pull'), 'bottle');
    expect(canRig(bottle, 'burner')).toBe(false);
    expect(rig(bottle, 'burner')).toBe(bottle);
    expect(canRig(rig(bottle, 'rod'), 'burner')).toBe(true);
    expect(canReserveStove(bottle)).toBe(false);
  });

  it('makes a gesture once: the same one again changes nothing', () => {
    const pulled = rig(idea, 'pull');
    expect(rig(pulled, 'pull')).toBe(pulled);
  });

  it('pushes the stove out once: nothing is left to take apart in a kitchen without it', () => {
    const reserved = reserveStove(built);
    expect(stoveReserved(reserved)).toBe(true);
    expect(canReserveStove(reserved)).toBe(false);
    expect(RIG_STEPS.some(step => canRig(reserved, step))).toBe(false);
  });

  it('takes its daylight: two hours for the whole work, and nothing to push it out', () => {
    expect(RIG_TOTAL_HOURS).toBe(2);
    expect(built.hoursLeft).toBe(idea.hoursLeft - RIG_TOTAL_HOURS);
    expect(reserveStove(built).hoursLeft).toBe(built.hoursLeft);
    for (const step of RIG_STEPS) expect(RIG_HOURS[step], step).toBeGreaterThan(0);
  });

  it('leaves the work where it is when the day has run out, for the night to find', () => {
    const late = { ...rig(idea, 'pull'), hoursLeft: 0.25 };
    expect(canRig(late, 'bottle')).toBe(true);
    expect(hasDaylight(late, RIG_HOURS.bottle)).toBe(false);
    expect(rig(late, 'bottle')).toBe(late);
    expect(kitchenStage(late)).toBe('pulled');
    expect(nightKitchenPicture(kitchenStage(late))).toBe('nightStoveAtDoor');
    // With exactly what a gesture takes, it is made and the day is over.
    const just = rig({ ...late, hoursLeft: RIG_HOURS.bottle }, 'bottle');
    expect(kitchenStage(just)).toBe('bottle');
    expect(just.hoursLeft).toBe(0);
    expect(nightKitchenPicture(kitchenStage(just))).toBe('nightBottleOnStove');
  });

  it('keeps the stove of an older save out of the kitchen, with no gesture recorded', () => {
    const old = deserialize(serialize(markEpic(markEpic(on(2), 'menu'), 'stove')))!;
    expect(stoveReserved(old)).toBe(true);
    expect(kitchenStage(old)).toBe('gone');
    expect(kitchenView(old)).toBe('reserved');
  });
});

describe('what only looks like a tank, a tube or a setting', () => {
  const idea = markEpic(on(2), 'menu');
  const upTo = (...steps: RigStep[]): GameState => steps.reduce((state, step) => rig(state, step), idea);
  const INSTEAD: Readonly<Record<WrongTurn, RigStep>> = { mains: 'bottle', lamp: 'rod', tap: 'rod', spoon: 'rod', full: 'dial', low: 'dial' };
  const BEFORE: Readonly<Record<RigStep, RigStep[]>> = { pull: [], bottle: ['pull'], rod: ['pull', 'bottle'], burner: ['pull', 'bottle', 'rod'], dial: ['pull', 'bottle', 'rod', 'burner'] };

  it('is offered beside the gesture it stands in for, and neither before nor after it', () => {
    for (const turn of WRONG_TURNS) {
      const beside = upTo(...BEFORE[INSTEAD[turn]]);
      expect(canStray(idea, turn), turn).toBe(INSTEAD[turn] === 'pull');
      expect(canStray(beside, turn), turn).toBe(true);
      expect(canStray(rig(beside, INSTEAD[turn]), turn), turn).toBe(false);
    }
    expect(canStray(on(2), 'mains')).toBe(false);
  });

  it('costs its daylight and leaves the kitchen as it was', () => {
    for (const turn of WRONG_TURNS) {
      const beside = upTo(...BEFORE[INSTEAD[turn]]);
      const after = stray(beside, turn);
      expect(after.hoursLeft, turn).toBe(beside.hoursLeft - wrongTurnHours(turn));
      expect(kitchenStage(after), turn).toBe(kitchenStage(beside));
      expect(RIG_STEPS.map(step => rigDone(after, step)), turn).toEqual(RIG_STEPS.map(step => rigDone(beside, step)));
      // The right gesture is still open after it.
      expect(canRig(after, INSTEAD[turn]), turn).toBe(true);
    }
  });

  it('is tried once: the same one again takes nothing more', () => {
    const tried = stray(upTo('pull'), 'mains');
    expect(strayed(tried, 'mains')).toBe(true);
    expect(canStray(tried, 'mains')).toBe(false);
    expect(stray(tried, 'mains')).toBe(tried);
  });

  it('is not tried in daylight the day no longer has', () => {
    const late = { ...upTo('pull', 'bottle'), hoursLeft: 0.5 };
    expect(stray(late, 'tap')).toBe(late);
    expect(stray(late, 'lamp').hoursLeft).toBe(0);
  });

  it('adds up: every wrong turn taken more than doubles the work, and the count is kept for the end', () => {
    let state = upTo('pull');
    state = stray(state, 'mains');
    state = rig(state, 'bottle');
    for (const turn of ['lamp', 'tap', 'spoon'] as const) state = stray(state, turn);
    state = rig(rig(state, 'rod'), 'burner');
    for (const turn of ['full', 'low'] as const) state = stray(state, turn);
    state = reserveStove(rig(state, 'dial'));
    const lost = WRONG_TURNS.reduce((hours, turn) => hours + wrongTurnHours(turn), 0);
    expect(strayHours(state)).toBe(lost);
    expect(lost).toBeGreaterThan(RIG_TOTAL_HOURS);
    expect(state.hoursLeft).toBe(idea.hoursLeft - RIG_TOTAL_HOURS - lost);
    expect(strayHours(upTo('pull', 'bottle', 'rod', 'burner', 'dial'))).toBe(0);
  });
});

describe('what he said in front of the page on the snack wall', () => {
  const fired = fireStove(carryStoveOut(reserveStove(on(2))));

  it('settles the first burst with its night, like the trip itself', () => {
    const reloaded = deserialize(serialize({ ...fired, phase: 'night' }))!;
    expect(epicFlag(reloaded, 'stoveFired')).toBe(0);
    const dawn = deserialize(serialize({ ...fired, phase: 'morning' }))!;
    expect(epicFlag(dawn, 'stoveFired')).toBe(1);
  });

  it('comes back in the notebook only if he burnt some and the baker asked after his wife', () => {
    expect(stoveEcho(fired)).toBe(false);
    expect(stoveEcho(markEpic(on(5), 'bakerWife'))).toBe(false);
    expect(stoveEcho(markEpic(carryStoveOut(reserveStove(on(2))), 'bakerWife'))).toBe(false);
    expect(stoveEcho(markEpic(fired, 'bakerWife'))).toBe(true);
  });
});

describe('a burst of flame on the doorstep', () => {
  it('lights the yard as the plume arrives, then holds a short reflection at the contact', () => {
    const view = cameraView('portail', { x: 0, y: 0, w: 896, h: 420 }, 1.1);
    const contact = { x: 638, y: 130 };
    const burst = { aim: 638, wind: .5, contacts: [contact] };
    const sources = (age: number) => porchLights(view, { ...burst, age });
    expect(sources(.015).length).toBeLessThan(sources(.12).length);
    expect(sources(.06).some(light => light.lift === 14)).toBe(false);
    const reflected = sources(.15).find(light => light.lift === 14)!;
    const hit = project(view, reflected.gx, reflected.gy);
    expect(hit.x).toBeCloseTo(contact.x);
    expect(hit.y).toBeCloseTo(contact.y);
    expect(sources(PORCH_BURST_SECONDS + .09)).toHaveLength(2);
    expect(sources(PORCH_RESIDUE_SECONDS)).toEqual([]);
  });

  // Two nights from the same seed walk in step until one of them is caught in the burst.
  function twins() {
    const state = newGame(8);
    const sims = [0, 1].map(() => new NightSim(2, { ...state.yard, devices: [] }, state.seed)) as [NightSim, NightSim];
    while (!sims[0].enemies.some(e => e.action === 'walk')) for (const sim of sims) sim.step(STEP);
    const id = sims[0].enemies.find(e => e.action === 'walk')!.id;
    const [burnt, spared] = sims.map(sim => sim.enemies.find(e => e.id === id)!) as [NightSim['enemies'][number], NightSim['enemies'][number]];
    for (const walker of [burnt, spared]) walker.hp = 999;
    return { sims, burnt, spared };
  }
  const walk = (sims: readonly NightSim[], seconds: number) => {
    for (let t = 0; t < Math.round(seconds / STEP); t++) for (const sim of sims) sim.step(STEP);
  };

  it('slows those it catches the way the floodlight does, then lets them go', () => {
    const { sims, burnt, spared } = twins();
    const sector = sectorOf(Math.floor(burnt.x), Math.floor(burnt.y));
    expect(sims[0].epicStrike(sector, 'flame', new Set([burnt.id]))).toBe(1);
    expect(burnt.lit).toBe(false);
    const from = { burnt: burnt.travel, spared: spared.travel };
    walk(sims, 1);
    expect(spared.travel - from.spared).toBeGreaterThan(0.2);
    expect(burnt.travel - from.burnt).toBeCloseTo((spared.travel - from.spared) * COMBAT.litSpeedMultiplier, 5);
    walk(sims, FLAME_DAZZLE_SECONDS);
    expect(burnt.dazzledFor).toBe(0);
    const later = { burnt: burnt.travel, spared: spared.travel };
    walk(sims, 0.5);
    expect(burnt.travel - later.burnt).toBeCloseTo(spared.travel - later.spared, 5);
  });

  it('clears the doorstep as the gas is opened: those at the door fall, those on the path give ground, nobody is left within reach', () => {
    const state = newGame(8);
    const sim = new NightSim(2, { ...state.yard, devices: [] }, state.seed);
    while (sim.enemies.filter(e => e.alive && !e.def.boss).length < 3) sim.step(STEP);
    const [atDoor, onPath, farOff] = sim.enemies.filter(e => e.alive && !e.def.boss) as [NightSim['enemies'][number], NightSim['enemies'][number], NightSim['enemies'][number]];
    const door = ENTRIES.portail, away = (e: { x: number; y: number }) => Math.hypot(e.x - door.x - .5, e.y - door.y - .5);
    // Stand them on the path that leaves the front door, at chosen distances from it.
    const [dx, dy] = DOOR_OUTWARD.portail;
    const stand = (e: NightSim['enemies'][number], cells: number) => { e.x = door.x + .5 + dx * cells; e.y = door.y + .5 + dy * cells; e.target = 'portail'; };
    stand(atDoor, 1);
    stand(onPath, DOORSTEP_SPIT_CELLS + 1);
    stand(farOff, DOORSTEP_GLARE_CELLS + 2);
    for (const e of [atDoor, onPath, farOff]) expect(sectorOf(Math.floor(e.x), Math.floor(e.y))).toBe('portail');
    const before = { onPath: away(onPath), farOff: away(farOff) };
    expect(sim.threat('portail').atDoor).toBe(1);
    expect(sim.clearDoorstep('portail')).toEqual({ fell: 1, recoiled: 1 });
    expect(atDoor.alive).toBe(false);
    expect(onPath.alive).toBe(true);
    expect(away(onPath)).toBeGreaterThan(before.onPath);
    expect(onPath.dazzledFor).toBe(FLAME_DAZZLE_SECONDS);
    expect(away(farOff)).toBe(before.farOff);
    expect(farOff.dazzledFor).toBeUndefined();
    expect(sim.threat('portail').atDoor).toBe(0);
  });

  it('loses the night, and says where, when he is caught on his porch before the key turns', () => {
    const state = newGame(8);
    const sim = new NightSim(2, { ...state.yard, devices: [] }, state.seed);
    sim.step(STEP);
    expect(sim.report().caughtOnPorch).toBeUndefined();
    sim.catchOnPorch();
    for (let t = 0; t < 600 && sim.outcome === 'ongoing'; t++) sim.step(STEP);
    expect(sim.outcome).toBe('overrun');
    const report = sim.report();
    expect(report).toMatchObject({ survived: false, caughtOnPorch: true });
    expect(fallenHouseOf({ lastNight: report, day: 2, shed: state.shed })).toMatchObject({ night: 2, porch: true, dry: false });
    const { caughtOnPorch: _caught, ...elsewhere } = report;
    expect(fallenHouseOf({ lastNight: elsewhere, day: 2, shed: state.shed }).porch).toBe(false);
  });

  it('leaves the walkers outside the burst at their own pace', () => {
    const { sims, burnt, spared } = twins();
    const sector = sectorOf(Math.floor(burnt.x), Math.floor(burnt.y));
    expect(sims[0].epicStrike(sector, 'flame', new Set())).toBe(0);
    walk(sims, 1);
    expect(burnt.dazzledFor).toBeUndefined();
    expect(burnt.travel).toBeCloseTo(spared.travel, 5);
  });
});

describe('one more bottle before the migration', () => {
  const ready = reserveStove(on(2));
  const burn = (day: number) => fireStove(carryStoveOut(on(day, ready)));
  function shop(state: GameState) {
    const visit = travelTo(state, 'grocery');
    if (!visit.ok) throw new Error(visit.error.code);
    return { ...visit.value.state, encounter: null };
  }

  it.each([2, 3, 4])('after night %i the camper calls at the house the next morning only', night => {
    const next = on(night + 1, burn(night));
    expect(camperWarning(next)).toBe(true);
    expect(camperWarning(markEpic(next, 'grillTalk'))).toBe(false);
    expect(camperWarning(on(night + 2, next))).toBe(false);
    expect(spareOffered(on(5, next))).toBe(true);
    expect(stoveReady(next)).toBe(false);
  });

  it('keeps the spare off limits until a mistake and after the migration', () => {
    for (const state of [ready, on(5, ready), burn(5), on(6, burn(5)), on(6, burn(2))]) {
      const visit = shop(state);
      expect(tradeSpare(visit, 'work')).toBe(visit);
      expect(camperWarning(state)).toBe(false);
    }
    expect(stoveReady(on(5, ready))).toBe(true);
    expect(camperWarning(markEpic(on(3, ready), 'stoveFired'))).toBe(true);
  });

  it('takes wire from the trunk once and keeps enough time to drive home', () => {
    const visit = shop(on(5, burn(4)));
    expect(tradeSpare(visit, 'wire')).toBe(visit);
    const trip = visit.outing!;
    const stocked = { ...visit, hoursLeft: .5 + LOCATIONS.grocery.travelHours,
      outing: { ...trip, trunk: { ...trip.trunk, wire: 1 } } };
    expect(tradeSpare(stocked, 'work')).toBe(stocked);
    const trade = tradeSpare(stocked, 'wire');
    expect(trade.hoursLeft).toBe(LOCATIONS.grocery.travelHours);
    expect(trade.outing).toMatchObject({ trunk: { wire: 0 }, parted: { wire: 1 }, quiet: false });
    expect(tradeSpare(trade, 'wire')).toBe(trade);
    expect(stoveReady(deserialize(serialize(trade))!)).toBe(true);
  });

  it('can lose the spare too, and rewinds only the current outing on a night reload', () => {
    const visit = shop(on(3, burn(2)));
    const trade = tradeSpare(visit, 'work');
    expect(trade.hoursLeft).toBe(visit.hoursLeft - 1.5);
    expect(tradeSpare(trade, 'work')).toBe(trade);
    const home = { ...on(3, trade), outing: null };
    expect(kitchenView(home)).toBe('waiting');
    const spent = fireStove(home);
    const replay = deserialize(serialize({ ...spent, phase: 'night' }))!;
    expect(firstBurn(replay)).toBe(2);
    expect(stoveReady(replay)).toBe(true);
    const kept = deserialize(serialize({ ...spent, day: 4, phase: 'night' }))!;
    expect(stoveReady(kept)).toBe(false);
    expect(camperWarning(kept)).toBe(false);
    expect(spareOffered(kept)).toBe(false);
    expect(fireStove(kept)).toBe(kept);
    expect(deserialize(serialize({ ...spent, phase: 'lost', fate: 'charred' }))?.fate).toBe('charred');
  });
});

describe('the crowd of night 5', () => {
  const last = planForNight(5).waves.at(-1)!;
  const start = (group: (typeof last.groups)[number]) => group.delay;
  const end = (group: (typeof last.groups)[number]) => group.delay + (group.count - 1) * group.every;

  it('opens the last wave by the gate, after the Factrice and apart from the Tondeur', () => {
    const crowd = last.groups.filter((group) => group.sector === 'portail' && group.type !== 'mower');
    const bodies = crowd.reduce((sum, group) => sum + group.count, 0);
    expect(bodies).toBe(GATE_CROWD.walkers + GATE_CROWD.runners);
    expect(Math.min(...crowd.map(start))).toBe(4);
    expect(planForNight(5).waves.at(-2)?.groups.some(group => group.type === 'mail')).toBe(true);
    expect(planForNight(2).waves.at(-1)?.groups.some(group => group.type === 'mower')).toBe(true);
    expect(planForNight(2).waves.at(-1)?.groups.every(group => group.count < 12)).toBe(true);
  });

  it('keeps the other doors quiet while it lasts, and brings the stragglers after it', () => {
    const crowd = last.groups.filter((group) => group.sector === 'portail' && group.type !== 'mower');
    const over = Math.max(...crowd.map(end));
    for (const group of last.groups.filter((other) => !crowd.includes(other))) expect(start(group), `${group.sector} ${group.type}`).toBeGreaterThan(over);
    expect(last.groups.some(group => group.sector !== 'portail')).toBe(true);
  });
});

describe('the key in a shaking hand', () => {
  /** The passes in front of the keyhole from the moment the key is up, as [start, length] in seconds. */
  const passes = (calm: boolean, seconds: number) => {
    const found: [number, number][] = [];
    let since: number | null = null;
    for (let u = 0; u <= seconds; u += 0.005) {
      const inFront = Math.abs(keySway(u, calm)) < keyTolerance(calm);
      if (inFront && since === null) since = u;
      if (!inFront && since !== null) {
        found.push([since, u - since]);
        since = null;
      }
    }
    return found;
  };

  it('never strays further than the painted sway, with or without calm motion', () => {
    for (const calm of [false, true]) for (let u = 0; u < 40; u += 0.01) expect(Math.abs(keySway(u, calm))).toBeLessThanOrEqual(1);
  });

  it('gives at least three passes long enough to press on before the red bar is empty', () => {
    for (const calm of [false, true]) {
      const usable = passes(calm, keyDeadline(calm) - keyFumble(calm)).filter(([, length]) => length >= 0.15);
      expect(usable.length, calm ? 'calm' : 'shaking').toBeGreaterThanOrEqual(3);
    }
  });

  it('is a tremor, not a pendulum: no two passes of the first ten seconds last the same', () => {
    const lengths = passes(false, 10).map(([, length]) => length.toFixed(2));
    expect(new Set(lengths).size).toBeGreaterThan(lengths.length / 2);
    expect(new Set(passes(true, 10).slice(1).map(([, length]) => length.toFixed(1))).size).toBe(1);
  });
});

describe('the lance against the crowd', () => {
  it('drops whoever walks or runs with one burst, and leaves a brute and the Mower standing', () => {
    for (const type of ['shambler', 'runner'] as const) expect(ENEMIES[type].hp, type).toBeLessThanOrEqual(FLAME_BURST_DAMAGE);
    for (const type of ['brute', 'mower'] as const) expect(ENEMIES[type].hp, type).toBeGreaterThan(FLAME_BURST_DAMAGE * 2);
    const state = newGame(8);
    const sim = new NightSim(2, { ...state.yard, devices: [] }, state.seed);
    while (!sim.enemies.some((e) => e.alive)) sim.step(STEP);
    const walker = sim.enemies.find((e) => e.alive)!;
    expect(sim.epicStrike(sectorOf(Math.floor(walker.x), Math.floor(walker.y)), 'flame', new Set([walker.id]))).toBe(1);
    expect(walker.alive).toBe(false);
  });

  it('lets nobody into the house by the door he stands in front of, open or not, until he is back in', () => {
    const state = newGame(8);
    const sim = new NightSim(2, { ...state.yard, devices: [] }, state.seed);
    while (sim.enemies.filter((e) => e.alive && !e.def.boss).length < 2) sim.step(STEP);
    const door = ENTRIES.portail;
    for (const e of sim.enemies.filter((other) => other.alive)) {
      e.x = door.x + 0.5;
      e.y = door.y + 1.2;
      e.target = 'portail';
    }
    sim.barricades.portail.hp = 0;
    sim.standOnDoorstep('portail');
    for (let t = 0; t < 120; t++) sim.step(STEP, true);
    expect(sim.houseHp).toBe(state.yard.houseHp);
    expect(sim.intrudersInside).toBe(0);
    expect(sim.threat('portail').atDoor).toBeGreaterThanOrEqual(2);
    sim.standOnDoorstep(null);
    for (let t = 0; t < 30; t++) sim.step(STEP, true);
    expect(sim.houseHp).toBeLessThan(state.yard.houseHp);
  });
});

describe('the morning kept for a lost night 2', () => {
  afterEach(() => vi.unstubAllGlobals());
  const storage = () => {
    const kept = new Map<string, string>();
    vi.stubGlobal('sessionStorage', { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value) });
  };
  const lost = (state: GameState, night: number): GameState => ({ ...state, phase: 'lost', lastNight: { night } as GameState['lastNight'] });

  it('keeps the earliest hour seen of the day, and hands it back when night 2 is lost', () => {
    storage();
    const morning = on(2);
    rememberDaybreak(morning);
    rememberDaybreak({ ...morning, hoursLeft: morning.hoursLeft - 4 });
    expect(daybreakOf(lost(morning, 2))?.hoursLeft).toBe(morning.hoursLeft);
    // Something noticed at home before leaving costs no hour: the later look at the same hour is the one kept.
    const noticed = markEpic(morning, 'found.cone');
    rememberDaybreak(noticed);
    expect(epicFlag(daybreakOf(lost(morning, 2))!, 'found.cone')).toBe(1);
  });

  it('is not offered for another night, another run, or a tab that kept nothing', () => {
    expect(daybreakOf(lost(on(2), 2))).toBeNull();
    storage();
    rememberDaybreak(on(3));
    expect(daybreakOf(lost(on(3), 3))).toBeNull();
    rememberDaybreak(on(2));
    expect(daybreakOf(lost(on(2, newGame(99)), 2))).toBeNull();
    expect(daybreakOf(lost(on(2), 2))).not.toBeNull();
  });
});
