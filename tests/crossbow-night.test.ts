import { describe, expect, it } from 'vitest';
import { boltsIn, boltsLeft, crossbowReady, QUIVER, recordBoltHits, spendBolt, takeCrossbow } from '../src/core/crossbow';
import { boltInNeighbour, boltTargets, boltWords, CROSSBOW_LINES, countLine, keepBoltsShot, neighbourLine, neighbourPronoun, OPENINGS, refusalLine, SORTIE, sortieRefusal, sillOf } from '../src/core/crossbow-night';
import { Trip } from '../src/core/crossbow-pick';
import { BOSS } from '../src/core/data/enemies';
import { LOCATIONS } from '../src/core/data/locations';
import { newGame } from '../src/core/game';
import { ENTRIES, sectorOf } from '../src/core/map';
import { BOLT_STOP_SECONDS, NEIGHBOUR_BOLTS, NightSim, hoistAge, type Enemy, type SimEvent } from '../src/core/night';
import { deserialize, serialize } from '../src/core/save';
import { SECTOR_IDS, type GameState, type SectorId, type YardState } from '../src/core/types';
import { en } from '../src/i18n/en';
import { fr } from '../src/i18n/fr';
import { layout } from './operator';

const STEP = 1 / 60;
const CASE = LOCATIONS.garage.spots.findIndex(spot => spot.key === 'crossbow');

/** A yard with nothing in it and doors that do not give: the neighbour does what he came for undisturbed. */
function bareYard(seed = 11): YardState {
  const yard = newGame(seed).yard;
  const barricades = Object.fromEntries(SECTOR_IDS.map(s => [s, { ...yard.barricades[s], hp: 100000 }])) as YardState['barricades'];
  return { ...yard, devices: [], barricades, houseHp: 100000 };
}

function run(sim: NightSim, until: (sim: NightSim) => boolean, log?: SimEvent[], outside = false): void {
  while (sim.outcome === 'ongoing' && !until(sim)) {
    sim.step(STEP, outside);
    const events = sim.drainEvents();
    log?.push(...events);
  }
}

const neighbour = (sim: NightSim, type: Enemy['type']) => sim.enemies.find(e => e.type === type && e.alive);

/** The first bolt, which he walks off, then the one that gives him his count: what that second one did. */
function twoBolts(sim: NightSim, e: Enemy): ReturnType<NightSim['boltKill']> {
  expect(sim.boltKill(e.id)).toBe('planted');
  return sim.boltKill(e.id);
}

/** A campaign that has opened the case at the garage and taken the crossbow out. */
function armed(): GameState {
  const base = newGame(7);
  const garage = { ...base.locations.garage, searched: [CASE] };
  return takeCrossbow({ ...base, locations: { ...base.locations, garage } });
}

describe('a bolt in an infected', () => {
  it('drops an ordinary infected at once, whatever he stands in, and nothing that is not one of the lot', () => {
    const sim = new NightSim(3, bareYard(), 11);
    run(sim, s => s.enemies.filter(e => e.alive).length >= 3);
    const [a, b] = sim.enemies.filter(e => e.alive) as [Enemy, Enemy];
    b.shielded = true;
    b.nettedFor = 2;
    expect(sim.boltKill(a.id)).toBe('killed');
    expect(sim.boltKill(b.id)).toBe('killed');
    expect(a.alive || b.alive).toBe(false);
    expect(sim.report().kills[a.type]).toBeGreaterThanOrEqual(1);
    // A body already down, and any id the lot does not hold, take nothing.
    expect(sim.boltKill(a.id)).toBe('none');
    const ids = new Set(sim.enemies.map(e => e.id));
    for (let id = -5; id < 500; id++) if (!ids.has(id)) expect(sim.boltKill(id)).toBe('none');
  });

  it('marks the blow as a bolt, so the desk does not play a club over the sound heard at the opening', () => {
    const sim = new NightSim(3, bareYard(), 11);
    run(sim, s => s.enemies.some(e => e.alive));
    sim.drainEvents();
    sim.boltKill(sim.enemies.find(e => e.alive)!.id);
    const hits = sim.drainEvents().filter(e => e.type === 'enemy_hit');
    expect(hits.length).toBe(1);
    expect(hits.every(e => e.type === 'enemy_hit' && e.bolt === true)).toBe(true);
  });
});

describe('a neighbour who is hit finishes once what he came to do, then falls', () => {
  it('Gérard raises the hoist and falls as the chain goes taut: an armed hoist stopped, the slip nailed', () => {
    const sim = new NightSim(4, bareYard(), 11);
    const log: SimEvent[] = [];
    run(sim, s => !!neighbour(s, 'mechanic'), log);
    const gerard = neighbour(sim, 'mechanic')!;
    expect(twoBolts(sim, gerard)).toBe('marked');
    let pull = 0;
    let blows = 0;
    run(sim, () => {
      pull = Math.max(pull, hoistAge(gerard) ?? 0);
      if (gerard.gripTarget !== null) blows++;
      return !gerard.alive;
    }, log);
    expect(gerard.alive).toBe(false);
    // He fell on the tick the last link seated, before the blow could come down.
    expect(pull).toBeGreaterThan(BOSS.mechanic.chainSeconds - 2 * STEP);
    expect(pull).toBeLessThan(BOSS.mechanic.chainSeconds);
    // The blow never lands.
    expect(blows).toBe(0);
    const report = sim.report();
    expect(report.mechanicStoppedAt).toBeDefined();
    expect(report.bossDefeated).toBe('mechanic');
    expect(log.filter(e => e.type === 'bolt_fell')).toEqual([expect.objectContaining({ boss: 'mechanic', id: gerard.id })]);
    expect(log.filter(e => e.type === 'interrupt')).toHaveLength(1);
  });

  it('Gérard whose hoist a trap already stopped falls at once, and the slip stays on the first door', () => {
    const sim = new NightSim(4, bareYard(), 11);
    run(sim, s => (hoistAge(neighbour(s, 'mechanic') ?? ({} as Enemy)) ?? 0) >= 0.3);
    const gerard = neighbour(sim, 'mechanic')!;
    // A log's swing, as the desk would give it.
    (sim as unknown as { interrupt(e: Enemy): void }).interrupt(gerard);
    const stopped = sim.report().mechanicStoppedAt;
    expect(stopped).toBeDefined();
    expect(twoBolts(sim, gerard)).toBe('felled');
    expect(gerard.alive).toBe(false);
    expect(sim.report().mechanicStoppedAt).toBe(stopped);
  });

  it('la Factrice knocks twice, waits her six seconds, the letter goes under the door; she falls in the lane, never « missed »', () => {
    const sim = new NightSim(5, bareYard(), 11);
    const log: SimEvent[] = [];
    run(sim, s => !!neighbour(s, 'mail'), log);
    const factrice = neighbour(sim, 'mail')!;
    expect(twoBolts(sim, factrice)).toBe('marked');
    run(sim, () => !factrice.alive, log);
    const stages = log.flatMap(e => e.type === 'registered_letter' ? [e.stage] : []);
    expect(stages).toEqual(['knock', 'knock', 'waiting', 'delivered']);
    const delivered = log.findIndex(e => e.type === 'registered_letter' && e.stage === 'delivered');
    expect(log.slice(delivered).some(e => e.type === 'bolt_fell' && e.boss === 'mail')).toBe(true);
    const report = sim.report();
    expect(report.letterDelivered).toBe(true);
    expect(report.bossDefeated).toBe('mail');
  });

  it('la Factrice whose letter is already under the door falls at once', () => {
    const sim = new NightSim(5, bareYard(), 11);
    run(sim, s => s.report().letterDelivered === true);
    const factrice = neighbour(sim, 'mail')!;
    expect(twoBolts(sim, factrice)).toBe('felled');
    expect(sim.report().letterDelivered).toBe(true);
  });

  it('le Chef blows once, and his whistle is in the grass where he falls', () => {
    const sim = new NightSim(6, bareYard(), 11);
    const log: SimEvent[] = [];
    run(sim, s => !!neighbour(s, 'chief'), log);
    const chef = neighbour(sim, 'chief')!;
    log.length = 0;
    expect(twoBolts(sim, chef)).toBe('marked');
    run(sim, () => !chef.alive, log);
    expect(log.filter(e => e.type === 'telegraph' && e.kind === 'whistle')).toHaveLength(1);
    expect(log.some(e => e.type === 'bolt_fell' && e.boss === 'chief')).toBe(true);
    expect(sim.report().chiefFellAt).toBeDefined();
    expect(sim.report().bossDefeated).toBe('chief');
  });

  it('la Maire finishes one speech, its reinforcements arrive, then she falls; after a speech she falls at once', () => {
    const sim = new NightSim(7, bareYard(), 11);
    const log: SimEvent[] = [];
    run(sim, s => !!neighbour(s, 'mayor'), log);
    const maire = neighbour(sim, 'mayor')!;
    log.length = 0;
    expect(twoBolts(sim, maire)).toBe('marked');
    run(sim, () => !maire.alive, log);
    expect(log.filter(e => e.type === 'reinforcements')).toHaveLength(1);
    expect(log.some(e => e.type === 'bolt_fell' && e.boss === 'mayor')).toBe(true);
    expect(sim.report().bossDefeated).toBe('mayor');

    const again = new NightSim(7, bareYard(), 11);
    const seen: SimEvent[] = [];
    run(again, s => seen.some(e => e.type === 'reinforcements'), seen);
    expect(twoBolts(again, neighbour(again, 'mayor')!)).toBe('felled');
  });

  it('le Tondeur mows one strip to the door, then falls', () => {
    const sim = new NightSim(2, bareYard(), 11);
    run(sim, s => !!neighbour(s, 'mower'));
    const mower = neighbour(sim, 'mower')!;
    const sector = mower.boss!.sector;
    expect(twoBolts(sim, mower)).toBe('marked');
    const log: SimEvent[] = [];
    run(sim, () => !mower.alive, log);
    expect(sim.decals.filter(d => d.kind === 'mown').length).toBeGreaterThanOrEqual(3);
    expect(log.some(e => e.type === 'barricade_hit' && e.sector === sector)).toBe(true);
    expect(sim.report().bossDefeated).toBe('mower');
  });

  it('a neighbour with one bolt in him is still a target; with his count, not one a third bolt could be wasted on', () => {
    const sim = new NightSim(7, bareYard(), 11);
    run(sim, s => !!neighbour(s, 'mayor'));
    const maire = neighbour(sim, 'mayor')!;
    expect(sim.boltKill(maire.id)).toBe('planted');
    expect(boltTargets(sim, () => true)).toContain(maire.id);
    expect(sim.boltKill(maire.id)).toBe('marked');
    expect(sim.boltKill(maire.id)).toBe('none');
    expect(maire.bolt?.hits).toBe(NEIGHBOUR_BOLTS);
    expect(boltTargets(sim, () => true)).not.toContain(maire.id);
  });
});

describe('the first bolt in a neighbour', () => {
  it('stays in him and holds him where he stands, then he walks on: no fall, no kill', () => {
    const sim = new NightSim(5, bareYard(), 11);
    const log: SimEvent[] = [];
    run(sim, s => { const f = neighbour(s, 'mail'); return !!f && f.action === 'walk'; }, log);
    const factrice = neighbour(sim, 'mail')!;
    const hp = factrice.hp;
    log.length = 0;
    expect(sim.boltKill(factrice.id)).toBe('planted');
    expect(factrice.bolt).toEqual({ hits: 1, fallAt: null });
    expect(factrice.stunnedFor).toBe(BOLT_STOP_SECONDS);
    const at = { x: factrice.x, y: factrice.y };
    run(sim, s => s.time >= 0, log);
    const stopUntil = sim.time + BOLT_STOP_SECONDS - 2 * STEP;
    run(sim, s => s.time >= stopUntil, log);
    expect(factrice.alive).toBe(true);
    expect(Math.hypot(factrice.x - at.x, factrice.y - at.y)).toBeLessThan(0.05);
    run(sim, s => s.time >= stopUntil + 3, log);
    expect(factrice.alive).toBe(true);
    expect(Math.hypot(factrice.x - at.x, factrice.y - at.y)).toBeGreaterThan(0.3);
    expect(factrice.hp).toBe(hp);
    expect(log.some(e => e.type === 'bolt_fell' || e.type === 'boss_dead' || e.type === 'enemy_dead')).toBe(false);
    // The blow is shown as a bolt's, and costs her nothing.
    expect(log.filter(e => e.type === 'enemy_hit')).toEqual([expect.objectContaining({ bolt: true, amount: 0 })]);
    const report = sim.report();
    expect(report.bossDefeated).toBeNull();
    expect(report.kills.mail ?? 0).toBe(0);
  });

  it('at her door waiting for the signature, la Factrice is held, not turned away: the letter still goes under the door', () => {
    const sim = new NightSim(5, bareYard(), 11);
    const log: SimEvent[] = [];
    run(sim, s => s.enemies.some(e => e.type === 'mail' && e.boss?.phase === 'signature'), log);
    const factrice = neighbour(sim, 'mail')!;
    expect(sim.boltKill(factrice.id)).toBe('planted');
    run(sim, s => s.report().letterDelivered === true, log);
    const stages = log.flatMap(e => e.type === 'registered_letter' ? [e.stage] : []);
    expect(stages).not.toContain('missed');
    expect(factrice.alive).toBe(true);
  });

  it('stops Gérard\'s hoist as a log does: the slip stays on the door, and the second bolt drops him at once', () => {
    const sim = new NightSim(4, bareYard(), 11);
    run(sim, s => (hoistAge(neighbour(s, 'mechanic') ?? ({} as Enemy)) ?? 0) >= 0.3);
    const gerard = neighbour(sim, 'mechanic')!;
    expect(sim.boltKill(gerard.id)).toBe('planted');
    expect(gerard.alive).toBe(true);
    expect(sim.report().mechanicStoppedAt).toBeDefined();
    expect(sim.boltKill(gerard.id)).toBe('felled');
    expect(sim.report().bossDefeated).toBe('mechanic');
  });

  it('three bolts for the week cannot fell two neighbours: one and an infected, or three infected', () => {
    let state = armed();
    const felled: string[] = [];
    for (const night of [4, 6]) {
      const sim = new NightSim(night, bareYard(), 11);
      const type = night === 4 ? 'mechanic' : 'chief';
      run(sim, s => !!neighbour(s, type) && (night !== 6 || s.moonCub === null));
      const him = neighbour(sim, type)!;
      while (boltsLeft(state) > 0 && him.alive && (him.bolt?.hits ?? 0) < NEIGHBOUR_BOLTS) {
        if (sim.boltKill(him.id) !== 'none') state = spendBolt(state);
      }
      run(sim, () => !him.alive);
      if (!him.alive && him.bolt?.hits === NEIGHBOUR_BOLTS) felled.push(type);
    }
    expect(felled).toEqual(['mechanic']);
    expect(boltsLeft(state)).toBe(0);
  });
});

describe('what a bolt says, and what it leaves for the report', () => {
  it('says the count for every bolt; the line over a neighbour only for the bolt that gives him his count; the first is read, never said', () => {
    expect(boltWords('killed', null, 1)).toEqual({ count: 'vo_crossbow_count_1', neighbour: null, planted: null });
    expect(boltWords('planted', 'mail', 1)).toEqual({ count: 'vo_crossbow_count_1', neighbour: null, planted: 'she' });
    expect(boltWords('marked', 'mail', 2)).toEqual({ count: 'vo_crossbow_count_2', neighbour: 'vo_crossbow_neighbour_she', planted: null });
    expect(boltWords('marked', 'chief', 3)).toEqual({ count: 'vo_crossbow_count_3', neighbour: 'vo_crossbow_neighbour_he', planted: null });
    // His gesture already done, he falls at once: nothing is left for him to finish first.
    expect(boltWords('felled', 'chief', 3)).toEqual({ count: 'vo_crossbow_count_3', neighbour: null, planted: null });
    expect(boltWords('planted', 'chief', 2).planted).toBe('he');
    expect(fr.crossbowNight.planted).toEqual({ he: 'Le carreau est planté. Il marche encore.', she: 'Le carreau est planté. Elle marche encore.' });
    expect(en.crossbowNight.planted.she).toMatch(/She/);
    // The narration is no recording: nothing of it is under `voice`.
    expect(Object.values(fr.voice)).not.toContain(fr.crossbowNight.planted.he);
  });

  it('counts a bolt in a neighbour whatever it did to him, and nothing else', () => {
    expect((['planted', 'marked', 'felled'] as const).every(boltInNeighbour)).toBe(true);
    expect(boltInNeighbour('killed')).toBe(false);
    expect(boltInNeighbour('none')).toBe(false);
  });

  it('keeps the bolts that went into a neighbour until the report reads them, in the save', () => {
    const state = recordBoltHits(armed(), 'chief', 1);
    expect(boltsIn(state, 'chief')).toBe(1);
    expect(boltsIn(state, 'mail')).toBe(0);
    expect(boltsIn(recordBoltHits(state, 'chief', 2), 'chief')).toBe(2);
    expect(recordBoltHits(state, 'mail', 0)).toBe(state);
    expect(boltsIn(deserialize(serialize({ ...state, phase: 'morning' }))!, 'chief')).toBe(1);
  });
});

describe('the sortie', () => {
  it('goes by a door on the gate and back sides, by a window on the barn and orchard sides', () => {
    expect(OPENINGS).toEqual({ portail: 'door', grange: 'window', arriere: 'door', verger: 'window' });
  });

  it('a window takes longer to open and to nail back than a door takes to unbar and bar again', () => {
    expect(SORTIE.window.reach).toBeGreaterThan(SORTIE.door.reach);
    expect(SORTIE.window.back).toBeGreaterThan(SORTIE.door.back);
  });

  it('one arm cocks slower: the stirrup under the boot', () => {
    const sim = new NightSim(3, bareYard(), 11);
    const two = new Trip(sim, 'portail', -1, false, () => true);
    const one = new Trip(sim, 'portail', -1, true, () => true);
    expect(two.cocking(SORTIE.door.reach)).toBe(0);
    expect(one.cocking(SORTIE.door.reach)).toBeCloseTo(SORTIE.cockOneArm - SORTIE.door.reach);
  });

  it('is refused on a breached door, a crowded sill, while away for an intruder, with no bolt, and once it is over', () => {
    const sim = new NightSim(3, bareYard(), 11);
    expect(sortieRefusal(sim, 'portail', 3)).toBeNull();
    expect(sortieRefusal(sim, 'portail', 0)).toBe('bolts');
    expect(sortieRefusal(sim, 'portail', 3, true)).toBe('away');
    sim.barricades.portail.hp = 0;
    expect(sortieRefusal(sim, 'portail', 3)).toBe('breached');
    run(sim, s => s.enemies.some(e => e.alive && e.type === 'shambler'));
    const walker = sim.enemies.find(e => e.alive && e.type === 'shambler')!;
    const sill = sillOf('arriere');
    Object.assign(walker, { x: sill.x, y: sill.y });
    expect(sortieRefusal(sim, 'arriere', 3)).toBe('threshold');
    // Hammering at the door itself is as good as being on its step.
    const entry = ENTRIES.arriere;
    Object.assign(walker, { x: entry.x + 0.5, y: entry.y + 0.5 - 1.2 });
    expect(sortieRefusal(sim, 'arriere', 3)).toBe('threshold');
    // At a window nobody on the ground can reach him.
    const window = sillOf('verger');
    Object.assign(walker, { x: window.x, y: window.y });
    expect(sortieRefusal(sim, 'verger', 3)).toBeNull();
    (sim as unknown as { defense: unknown }).defense = { started: sim.time, nextShotAt: sim.time, intruders: [], clearSince: null, backAt: null };
    expect(sortieRefusal(sim, 'grange', 3)).toBe('away');
    (sim as unknown as { defense: unknown }).defense = null;
    sim.outcome = 'survived';
    expect(sortieRefusal(sim, 'grange', 3)).toBe('over');
  });

  it('an infected who comes within reach of the step pushes him back in: the bar goes back crooked, the bolt stays', () => {
    const sim = new NightSim(3, bareYard(), 11);
    run(sim, s => s.enemies.some(e => e.alive));
    const walker = sim.enemies.find(e => e.alive)!;
    walker.stunnedFor = 0;
    let shots = 0;
    const shoot = (id: number) => { shots++; return sim.boltKill(id); };
    const trip = new Trip(sim, 'arriere', walker.id, false, () => true);
    while (trip.phase === 'going') { sim.step(STEP, true); trip.tick(sim, shoot); }
    const before = sim.barricades.arriere.hp;
    const sill = sillOf('arriere');
    Object.assign(walker, { x: sill.x + 0.3, y: sill.y - 0.3, crawlDepth: 0, nettedFor: 0, stunnedFor: 0 });
    expect(trip.tick(sim, shoot)).toBe('pushed');
    expect(sim.barricades.arriere.hp).toBe(before - SORTIE.pushLoss);
    expect(trip.phase).toBe('back');
    while (trip.away) { sim.step(STEP, true); trip.tick(sim, shoot); }
    expect(shots).toBe(0);
    expect(trip.outcome).toBe('pushed');
  });

  it('a window is never rushed', () => {
    const sim = new NightSim(3, bareYard(), 11);
    run(sim, s => s.enemies.some(e => e.alive));
    const walker = sim.enemies.find(e => e.alive)!;
    const trip = new Trip(sim, 'grange', walker.id, false, () => true);
    while (trip.phase === 'going') { sim.step(STEP, true); trip.tick(sim, id => sim.boltKill(id)); }
    const sill = sillOf('grange');
    Object.assign(walker, { x: sill.x, y: sill.y, crawlDepth: 0, nettedFor: 0, stunnedFor: 0 });
    expect(trip.tick(sim, id => sim.boltKill(id))).not.toBe('pushed');
    expect(trip.outcome).not.toBe('pushed');
  });

  it('while he is out, the hand-fired traps, the cameras and the moped wait; the automatic ones go on; nobody answers an intruder until he is back', () => {
    const state = layout(newGame(11), 3);
    const sim = new NightSim(3, state.yard, 11);
    const log = sim.manualDevicesIn('portail').find(d => d.type === 'log')!;
    sim.step(STEP, true);
    expect(sim.trigger(log.id).ok).toBe(false);
    expect(sim.drainEvents()).toContainEqual(expect.objectContaining({ type: 'trigger_denied', reason: 'away' }));
    expect(sim.act({ kind: 'look', sector: 'verger' })).toBe('refused');
    expect(sim.launchMoped('portail')).toBe(false);
    let automatic = 0;
    const events: SimEvent[] = [];
    run(sim, s => s.time > 60, events, true);
    automatic = events.filter(e => e.type === 'trigger' && e.auto).length;
    expect(automatic).toBeGreaterThan(0);
    expect(events.some(e => e.type === 'trigger' && !e.auto)).toBe(false);
    sim.barricades.verger.hp = 0;
    run(sim, s => s.report().houseDamage > 0, events, true);
    expect(sim.awayFromDesk).toBe(false);
    expect(events.some(e => e.type === 'house_defense')).toBe(false);
    // Nobody stands in the open doorway while he is out: four more at that door get in, pay the house and wait.
    const walker = { ...sim.enemies.find(e => e.alive && !e.def.boss)!, target: 'verger' as const, x: ENTRIES.verger.x + .5, y: ENTRIES.verger.y + .5, nettedFor: 0, stunnedFor: 0, lureDevice: null, lureFor: 0 };
    delete walker.ebb;
    delete walker.waitFor;
    for (let n = 0; n < 4; n++) sim.enemies.push({ ...walker, id: 9000 + n });
    sim.step(STEP, true);
    expect(sim.enemies.some(e => e.alive && e.id >= 9000)).toBe(false);
    expect(sim.awayFromDesk).toBe(false);
    // Back in the house, he goes down for everyone who got in while he was out, in one sortie; then the desk answers again.
    sim.barricades.verger.hp = 100000;
    const inside = sim.intrudersInside;
    expect(inside).toBeGreaterThan(3);
    sim.step(STEP, false);
    expect(sim.awayFromDesk).toBe(true);
    const sortie: SimEvent[] = [];
    run(sim, s => !s.awayFromDesk, sortie, false);
    expect(sortie.filter(e => e.type === 'house_shot')).toHaveLength(inside);
    expect(sim.act({ kind: 'look', sector: 'verger' })).toBe('done');
  });
});

describe('who cannot be shot', () => {
  it('nobody goes out while the little one runs, and neither he nor his parents are entries a bolt can find', () => {
    const sim = new NightSim(6, bareYard(), 11);
    run(sim, s => s.moonCub !== null && s.enemies.some(e => e.alive));
    for (const sector of SECTOR_IDS) expect(sortieRefusal(sim, sector, 3)).toBe('cub');
    const ids = new Set(sim.enemies.map(e => e.id));
    const targets = boltTargets(sim, () => true);
    expect(targets.every(id => ids.has(id))).toBe(true);
    // The cub has no id; the parents' rushes are drawn by the scene, not stood up in the lot.
    expect('id' in (sim.moonCub as object)).toBe(false);
    sim.settlePack('allied');
    expect(sim.packRushes.length).toBeGreaterThan(0);
    expect(sim.packRushes.every(rush => !('id' in rush))).toBe(true);
    for (let id = 0; id < 400; id++) if (!ids.has(id)) expect(sim.boltKill(id)).toBe('none');
  });

  it('whoever holds a door from inside on the last night is not in the lot', () => {
    const ally = { sector: 'arriere' as SectorId, factor: 0.5, turnsAtWave: 2, loss: 0.5 };
    const sim = new NightSim(7, bareYard(), 11, null, null, ally);
    run(sim, s => s.waveIndex >= 3);
    expect(sim.heldDoor === null || sim.heldDoor === 'arriere').toBe(true);
    expect(sim.enemies.every(e => e.type !== ('camper' as Enemy['type']))).toBe(true);
    const ids = new Set(sim.enemies.map(e => e.id));
    expect(boltTargets(sim, (x, y) => sectorOf(Math.floor(x), Math.floor(y)) === 'arriere').every(id => ids.has(id))).toBe(true);
  });
});

describe('the bolts, across the week', () => {
  it('three from the case, one less each shot, kept in the save', () => {
    let state = armed();
    expect(crossbowReady(state)).toBe(true);
    expect(boltsLeft(state)).toBe(QUIVER);
    state = spendBolt(state);
    const reloaded = deserialize(serialize({ ...state, phase: 'morning' }))!;
    expect(boltsLeft(reloaded)).toBe(QUIVER - 1);
  });

  it('a save made during the night rewinds the night but keeps the bolt shot, as it keeps the moped released', () => {
    const state = spendBolt({ ...armed(), day: 5, phase: 'night' as const });
    const reloaded = deserialize(serialize(state))!;
    expect(reloaded.phase).toBe('day');
    expect(boltsLeft(reloaded)).toBe(QUIVER - 1);
  });

  it('a lost night played again starts from its evening, with what was shot that night still shot', () => {
    const evening = { ...armed(), day: 5, phase: 'night' as const };
    const lost = { ...spendBolt(spendBolt(evening)), phase: 'lost' as const };
    expect(boltsLeft(keepBoltsShot(evening, lost))).toBe(QUIVER - 2);
    expect(keepBoltsShot(evening, evening)).toBe(evening);
  });

  it('every sector the night shows has an opening, and every opening a refusal rule', () => {
    const sim = new NightSim(3, bareYard(), 11);
    for (const sector of SECTOR_IDS) {
      expect(OPENINGS[sector]).toMatch(/door|window/);
      expect(sortieRefusal(sim, sector, 1)).toBeNull();
    }
  });
});

describe('the caption over a neighbour a bolt has marked', () => {
  it('says « Elle » of la Factrice and la Maire, « Il » of the men, in both languages', () => {
    expect((['mower', 'mechanic', 'mail', 'chief', 'mayor'] as const).map(neighbourPronoun)).toEqual(['he', 'he', 'she', 'he', 'she']);
    expect((['mower', 'mechanic', 'mail', 'chief', 'mayor'] as const).map(neighbourLine)).toEqual(
      ['vo_crossbow_neighbour_he', 'vo_crossbow_neighbour_he', 'vo_crossbow_neighbour_she', 'vo_crossbow_neighbour_he', 'vo_crossbow_neighbour_she']);
    expect(fr.voice.vo_crossbow_neighbour_she).toBe('Elle a son compte. Elle finit d’abord.');
    expect(fr.voice.vo_crossbow_neighbour_he).toBe('Il a son compte. Il finit d’abord.');
    expect(en.voice.vo_crossbow_neighbour_she).toMatch(/^She.*She/);
  });
});

describe('what Hugo says at the opening', () => {
  it('counts the bolts of the week, one take each, and never past the third', () => {
    expect([1, 2, 3].map(countLine)).toEqual(['vo_crossbow_count_1', 'vo_crossbow_count_2', 'vo_crossbow_count_3']);
    expect(countLine(0)).toBe('vo_crossbow_count_1');
    expect(countLine(4)).toBe('vo_crossbow_count_3');
    expect([1, 2, 3].map(n => fr.voice[countLine(n)])).toEqual(['Un.', 'Deux.', 'Trois. Plus rien.']);
  });

  it('says why he will not open only when there is something to say about that side', () => {
    expect(refusalLine('breached')).toBe('vo_crossbow_refused_breached');
    expect(refusalLine('threshold')).toBe('vo_crossbow_refused_threshold');
    expect(refusalLine('cub')).toBe('vo_crossbow_refused_cub');
    for (const silent of ['bolts', 'away', 'over'] as const) expect(refusalLine(silent)).toBeNull();
  });

  it('keeps every line word for word between the subtitle and the recording, in both languages', async () => {
    const { AUDIO } = await import('../tools/audio-manifest.mjs' as string) as { AUDIO: { id: string; kind: string; role?: string; text: string }[] };
    const ids = [CROSSBOW_LINES.first, ...CROSSBOW_LINES.count, ...Object.values(CROSSBOW_LINES.neighbour), ...Object.values(CROSSBOW_LINES.refused),
      'vo_crossbow_case_bolts', 'vo_crossbow_case_idea'] as const;
    for (const id of ids) {
      const entry = AUDIO.find(e => e.id === id);
      expect(entry, id).toMatchObject({ kind: 'voice', role: 'hero' });
      expect(entry!.text.replace(/\[[^\]]*\]\s*/g, '').trim(), id).toBe(fr.voice[id]);
      expect(en.voice[id], id).toBeTruthy();
    }
  });
});
