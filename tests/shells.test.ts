import { describe, expect, it } from 'vitest';
import { LOCATIONS } from '../src/core/data/locations';
import { ONE_HAND } from '../src/core/data/desk';
import { fallenHouseOf } from '../src/core/finale';
import { arriveHome, concludeNight, leaveLocation, newGame, prepareSearch, startNight, travelTo } from '../src/core/game';
import { ENTRIES } from '../src/core/map';
import { DESK_RECOVERY_SECONDS, HOUSE_RETURN_SECONDS, NightSim, type SimEvent } from '../src/core/night';
import { deserialize, serialize } from '../src/core/save';
import { SHELLS, afterFiring, deskReturnRemark, shellStage, shellsOf, withShellsFound } from '../src/core/shells';
import type { GameState, LocationId, Result } from '../src/core/types';
import { en } from '../src/i18n/en';
import { fr } from '../src/i18n/fr';
import { scavengeEn } from '../src/i18n/scavenge-en';
import { scavengeFr } from '../src/i18n/scavenge-fr';

const tick = 1 / 60;
const unwrap = <T>(result: Result<T, unknown>): T => {
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  return result.value;
};

function advance(sim: NightSim, seconds: number): SimEvent[] {
  const events: SimEvent[] = [];
  for (let i = 0; i < Math.ceil(seconds / tick) && sim.outcome === 'ongoing'; i++) {
    sim.step(tick);
    events.push(...sim.drainEvents());
  }
  return events;
}

/** A night with `count` villagers standing in an open orchard door, and `shells` in the gun. */
function atOpenDoor(count: number, shells: number, hand = false): NightSim {
  const sim = new NightSim(1, { ...newGame(3).yard, houseHp: 100 }, 3, null, hand ? ONE_HAND : null, null, null, null, shells);
  advance(sim, (sim.secondsToNextSpawn() ?? 0) + tick);
  const actor = sim.enemies[0]!;
  sim.enemies.length = 0;
  sim.barricades.verger.hp = 0;
  const { x, y } = ENTRIES.verger;
  for (let id = 0; id < count; id++) sim.enemies.push({ ...actor, id: 100 + id, target: 'verger', x: x + .5, y: y + .5 });
  sim.drainEvents();
  return sim;
}

describe('the shotgun’s shells', () => {
  it('starts a run with twenty-eight, and gives a save written before shells existed the same count', () => {
    const fresh = newGame(1);
    expect(fresh.shells).toBe(SHELLS.start);
    expect(SHELLS.start).toBe(28);
    const { shells: _none, ...older } = fresh;
    const loaded = deserialize(JSON.stringify(older))!;
    expect(loaded.shells).toBeUndefined();
    expect(shellsOf(loaded)).toBe(28);
    expect(shellsOf(deserialize(serialize({ ...fresh, shells: 7 }))!)).toBe(7);
    // Not a count: dropped, and the run has what it started with.
    expect(shellsOf(deserialize(JSON.stringify({ ...fresh, shells: -3 }))!)).toBe(28);
  });

  it('reads the count as plenty, few, the last one and none', () => {
    expect([28, 8, 7, 2, 1, 0].map(shellStage)).toEqual(['plenty', 'plenty', 'low', 'low', 'last', 'empty']);
    expect(afterFiring({ shells: 3 }, 5).shells).toBe(0);
    expect(withShellsFound({} as { shells?: number }, 3).shells).toBe(31);
  });

  it('costs one shell a body: one blast puts one down, and the sortie stops three with three', () => {
    const sim = atOpenDoor(3, 20);
    const events = advance(sim, 10);
    const started = sim.firstHouseDefense!.started;
    const blasts = events.filter((e): e is Extract<SimEvent, { type: 'house_shot' }> => e.type === 'house_shot');
    expect(blasts.map((b) => b.shells)).toEqual([19, 18, 17]);
    // The old sortie: 2.5 s after he got up, then the pump worked between each.
    expect(blasts.map((b) => b.showAt! - started)).toEqual([expect.closeTo(2.5, 1), expect.closeTo(3.35, 1), expect.closeTo(4.2, 1)]);
    expect(sim.shells).toBe(17);
    expect(sim.report()).toMatchObject({ shellsFired: 3, indoorKills: 3 });
    expect(sim.awayFromDesk).toBe(false);
  });

  it('brings him back to the desk at the old time when the sortie stopped three or fewer', () => {
    for (const count of [1, 3]) {
      const sim = atOpenDoor(count, 20);
      advance(sim, tick);
      expect(sim.deskReturnIn).toBeCloseTo(HOUSE_RETURN_SECONDS, 1);
      advance(sim, HOUSE_RETURN_SECONDS - .1);
      expect(sim.awayFromDesk).toBe(true);
      expect(advance(sim, .2).some((e) => e.type === 'desk_return')).toBe(true);
      expect(sim.shells).toBe(20 - count);
    }
  });

  it('lets a fourth at once cost the house first, then a shell in the same sortie: he does not come back up before the last one', () => {
    const sim = atOpenDoor(4, 20);
    const damage = sim.enemies[0]!.def.houseDamage;
    const events = advance(sim, HOUSE_RETURN_SECONDS + .85 - .1);
    const started = sim.firstHouseDefense!.started;
    // The first paid to get in, two were met, the fourth was one more than he faces at once.
    expect(sim.houseHp).toBe(100 - 2 * damage);
    const blasts = events.filter((e): e is Extract<SimEvent, { type: 'house_shot' }> => e.type === 'house_shot');
    expect(blasts.map((b) => b.showAt! - started)).toEqual([2.5, 3.35, 4.2, 5.05].map((at) => expect.closeTo(at, 1)));
    expect(sim.shells).toBe(16);
    // One sortie, one blast longer than three take.
    expect(sim.awayFromDesk).toBe(true);
    expect(events.filter((e) => e.type === 'house_defense')).toHaveLength(1);
    expect(advance(sim, .2).some((e) => e.type === 'desk_return')).toBe(true);
    expect(sim.intrudersInside).toBe(0);
    advance(sim, DESK_RECOVERY_SECONDS + HOUSE_RETURN_SECONDS);
    expect(sim.houseHp).toBe(100 - 2 * damage);
    expect(sim.report()).toMatchObject({ shellsFired: 4, indoorKills: 4 });
  });

  it('fires the same with one arm: nothing in the rules slows the pump', () => {
    const two = atOpenDoor(3, 20);
    const one = atOpenDoor(3, 20, true);
    const times = (sim: NightSim) => advance(sim, 8).filter((e) => e.type === 'house_shot').map((e) => Math.round((e.showAt ?? 0) * 100));
    const oneArmed = times(one);
    expect(oneArmed).toHaveLength(3);
    expect(oneArmed).toEqual(times(two));
    expect(one.shells).toBe(two.shells);
  });

  it('warns at least one full sortie before the gun is empty', () => {
    const sim = atOpenDoor(3, SHELLS.low + 1);
    advance(sim, 10);
    expect(shellStage(sim.shells)).toBe('low');
    expect(deskReturnRemark(sim.shells, false)).toBe('low');
    expect(SHELLS.low).toBe(SHELLS.start / 4);
  });

  it('loses the house at once when someone gets in with the gun empty, and says how', () => {
    const sim = atOpenDoor(1, 0);
    const events = advance(sim, tick);
    expect(events.some((e) => e.type === 'house_dry')).toBe(true);
    expect(events.some((e) => e.type === 'house_defense')).toBe(false);
    advance(sim, 3);
    expect(sim.outcome).toBe('overrun');
    expect(sim.report().dry).toBe(true);
  });

  it('puts one down with the last shell and brings him back empty; the next one in takes the house', () => {
    const sim = atOpenDoor(1, 1);
    const entrant = { ...sim.enemies[0]! };
    const events = advance(sim, HOUSE_RETURN_SECONDS + .1);
    expect(events.filter((e) => e.type === 'house_shot')).toHaveLength(1);
    expect(events.some((e) => e.type === 'desk_return')).toBe(true);
    expect(sim.shells).toBe(0);
    expect(deskReturnRemark(sim.shells, false)).toBe('last');
    sim.enemies.push({ ...entrant, id: 300 });
    expect(advance(sim, tick).some((e) => e.type === 'house_dry')).toBe(true);
    advance(sim, 3);
    expect(sim.outcome).toBe('overrun');
    expect(sim.report()).toMatchObject({ dry: true, shellsFired: 1 });
  });

  it('clicks on an empty chamber when the last shell went into the one before him', () => {
    const sim = atOpenDoor(2, 1);
    const events = advance(sim, 6);
    expect(events.filter((e) => e.type === 'house_shot')).toHaveLength(1);
    expect(events.some((e) => e.type === 'house_dry')).toBe(true);
    expect(sim.outcome).toBe('overrun');
    expect(sim.report()).toMatchObject({ dry: true, shellsFired: 1 });
  });

  it('leaves the house to the old rule while shells are left: one who gets in while Hugo gets his breath back costs house, not shells', () => {
    const sim = atOpenDoor(1, 20);
    const entrant = { ...sim.enemies[0]! };
    advance(sim, HOUSE_RETURN_SECONDS + .1);
    const house = sim.houseHp;
    sim.enemies.push({ ...entrant, id: 300 });
    advance(sim, tick);
    expect(sim.houseHp).toBe(house - entrant.def.houseDamage);
    expect(sim.shells).toBe(19);
    expect(sim.outcome).toBe('ongoing');
  });

  it('is unlimited for a night given no count, as the balance sweeps had it', () => {
    const sim = new NightSim(1, newGame(1).yard, 1);
    expect(sim.shells).toBe(Infinity);
  });

  it('carries the count across the night: fired in the house, never refilled by itself', () => {
    const evening = unwrap(startNight(newGame(4)));
    const sim = atOpenDoor(2, shellsOf(evening));
    advance(sim, 8);
    const morning = concludeNight(evening, sim);
    expect(morning.shells).toBe(SHELLS.start - 2);
    expect(morning.lastNight?.shellsFired).toBe(2);
  });

  it('has Hugo say the last one went, or few are left once a night, as he gets back to the desk', () => {
    expect(deskReturnRemark(0, false)).toBe('last');
    expect(deskReturnRemark(SHELLS.low, false)).toBe('low');
    expect(deskReturnRemark(SHELLS.low, true)).toBe('victory');
    expect(deskReturnRemark(SHELLS.low + 1, false)).toBe('victory');
  });

  it('tells a house lost with an empty gun: after the neighbour’s sentence, or in place of the plain one', () => {
    const report = { night: 5, survived: false, kills: {}, breaches: 1, houseDamage: 100, devicesBroken: 0, barricadeDamage: { portail: 0, grange: 0, arriere: 0, verger: 0 }, triggers: 0, autoTriggers: 0, bossDefeated: null, durationSeconds: 90, cameraLost: null, traps: {}, dry: true as const };
    const lost = (extra = {}): GameState => ({ ...newGame(1), day: 5, phase: 'lost', lastNight: { ...report, ...extra } });
    expect(fallenHouseOf(lost())).toMatchObject({ neighbor: null, dry: true });
    expect(fallenHouseOf(lost({ bossArrived: 'mail' }))).toMatchObject({ neighbor: 'mail', dry: true });
    expect(fallenHouseOf(lost({ dry: undefined }))).toMatchObject({ dry: false });
    expect(fr.end.lostDry).toContain('{n}');
    expect(en.end.lostDry).toContain('{n}');
  });
});

describe('shells found by day', () => {
  const holding = Object.values(LOCATIONS).flatMap((location) => location.spots.filter((spot) => spot.shells).map((spot) => ({ location: location.id, spot })));

  it('lie where the village keeps them, a few at a time, in place of something else', () => {
    expect(holding.map(({ location, spot }) => `${location}.${spot.key}`).sort()).toEqual(['garage.locker', 'hardware.counter', 'police.locker']);
    for (const { spot } of holding) {
      const [min, max] = spot.shells!;
      expect(min).toBeGreaterThanOrEqual(2);
      expect(max).toBeLessThanOrEqual(4);
      // What it gives up: a single other resource is left beside the box.
      expect(Object.keys(spot.loot)).toHaveLength(1);
    }
    const total = holding.reduce((n, { spot }) => n + spot.shells![1], 0);
    expect(total).toBeLessThanOrEqual(10);
  });

  it('are named in the texts of the spots that hold them, in both languages', () => {
    for (const { location, spot } of holding) {
      const fr = (scavengeFr.spots as Record<string, Record<string, { clue: string }>>)[location]![spot.key]!.clue;
      const en = (scavengeEn.spots as Record<string, Record<string, { clue: string }>>)[location]![spot.key]!.clue;
      expect(fr).toMatch(/cartouches/);
      expect(en).toMatch(/shells|cartridges/);
    }
  });

  it('ride in the boot with the rest and count at the refuge only once unloaded', () => {
    const at = (state: GameState, id: LocationId) => unwrap(travelTo(state, id)).state;
    const shop = at(newGame(31), 'hardware');
    const counter = LOCATIONS.hardware.spots.findIndex((spot) => spot.key === 'counter');
    const attempt = unwrap(prepareSearch(shop, counter));
    const clean = attempt.graded('clean');
    expect(clean.shells).toBe(LOCATIONS.hardware.spots[counter]!.shells![1]);
    expect(clean.state.outing?.shells).toBe(clean.shells);
    expect(shellsOf(clean.state)).toBe(SHELLS.start);
    const road = unwrap(leaveLocation(clean.state)).state;
    const home = unwrap(arriveHome({ ...road, encounter: null }));
    expect(shellsOf(home.state)).toBe(SHELLS.start + clean.shells!);
    // A spot without shells rolls exactly what it rolled before.
    const timber = LOCATIONS.hardware.spots.findIndex((spot) => spot.key === 'timber');
    expect(unwrap(prepareSearch(shop, timber)).success.shells).toBeUndefined();
  });
});
