import { describe, expect, it } from 'vitest';
import { LAST_NIGHT } from '../src/core/data/waves';
import { markEpic } from '../src/core/epics';
import { newGame } from '../src/core/game';
import { LAST_WATCH, obeysWhistle, relayDials, relayWatch, relayWitnesses, whistleInPocket } from '../src/core/last-watch';
import { ENTRIES, LANES } from '../src/core/map';
import { NightSim, type Enemy } from '../src/core/night';
import { ENEMY_TYPE_IDS, SECTOR_IDS, type SectorId } from '../src/core/types';
import { layout, operate } from './operator';

const STEP = 1 / 60;

/** A last night with doors that cannot give, so only what is under test moves the numbers. */
function lastNight(seed = 21): NightSim {
  const state = newGame(seed);
  const barricades = { ...state.yard.barricades };
  for (const sector of SECTOR_IDS) barricades[sector] = { hp: 15000, level: 0 };
  return new NightSim(LAST_NIGHT, { ...state.yard, barricades, houseHp: 100000, devices: [] }, seed);
}

/** Runs until la Maire is on the lot with her file. */
function untilMayor(sim: NightSim): Enemy {
  for (let i = 0; i < 60 * 240; i++) {
    sim.step(STEP);
    const mayor = sim.enemies.find((e) => e.alive && e.type === 'mayor');
    if (mayor && sim.time > 4) return mayor;
  }
  throw new Error('La Maire never came');
}

const distanceTo = (e: Enemy, cell: { x: number; y: number }) => Math.hypot(e.x - (cell.x + 0.5), e.y - (cell.y + 0.5));

describe('the relay of the last night', () => {
  it('fixes both settings from the run, inside the dials’ travel', () => {
    for (const seed of [0, 1, 7, 255, 256, 65535, 0xffffffff, 123456789]) {
      const { frequency, phase } = relayDials(seed);
      expect(frequency).toBeGreaterThanOrEqual(3);
      expect(frequency).toBeLessThanOrEqual(7);
      expect(phase).toBeGreaterThanOrEqual(2);
      expect(phase).toBeLessThanOrEqual(7);
      expect(relayDials(seed)).toEqual({ frequency, phase });
    }
  });

  it('gives each setting a witness: the lamp, the child, and the mower for the first one nobody came to give', () => {
    expect(relayWitnesses(true, true)).toEqual({ frequency: 'lamp', phase: 'child' });
    expect(relayWitnesses(true, false)).toEqual({ frequency: 'lamp', phase: 'mower' });
    expect(relayWitnesses(false, true)).toEqual({ frequency: 'mower', phase: 'child' });
    // Alone, the mower gives one figure and the other is left to the trace.
    expect(relayWitnesses(false, false)).toEqual({ frequency: 'mower', phase: null });
  });

  it('puts the neighbour of night 3 at the back door and the family of night 6 at the gate, and nobody for an old save without them', () => {
    const base = { ...newGame(5), day: LAST_NIGHT };
    expect(relayWatch(base)).toEqual({ back: false, gate: false });
    expect(relayWatch(markEpic(base, 'neighbor'))).toEqual({ back: true, gate: false });
    expect(relayWatch(markEpic(base, 'cub'))).toEqual({ back: false, gate: true });
    expect(LAST_WATCH.lamp.door).toBe('arriere');
    expect(LAST_WATCH.passage.door).toBe('portail');
  });

  it('keeps the whistle in the pocket for the last night only, and only if it was picked up', () => {
    const base = { ...newGame(5), day: LAST_NIGHT };
    expect(whistleInPocket(base)).toBe(false);
    expect(whistleInPocket({ ...base, flags: { chiefWhistleBlown: 1 } })).toBe(true);
    expect(whistleInPocket({ ...base, day: LAST_NIGHT - 1, flags: { chiefWhistleBlown: 1 } })).toBe(false);
  });

  it('has only the villagers answer a police whistle', () => {
    expect(ENEMY_TYPE_IDS.filter(obeysWhistle)).toEqual(['shambler', 'runner', 'brute']);
  });
});

describe('who watches a door on the last night', () => {
  it('changes nothing until the relay is connected, and nothing at all when nobody answers', () => {
    const plain = lastNight();
    const alone = lastNight();
    alone.keepWatch({ back: false, gate: false });
    for (let i = 0; i < 60 * 40; i++) {
      plain.step(STEP);
      alone.step(STEP);
    }
    expect(alone.lampDoor).toBeNull();
    expect(alone.enemies.map((e) => [e.x, e.y, e.hp])).toEqual(plain.enemies.map((e) => [e.x, e.y, e.hp]));
    expect(alone.barricades).toEqual(plain.barricades);
  });

  it('lights whoever stands on the back doorstep and halves what the back door takes, until dawn', () => {
    const door: SectorId = LAST_WATCH.lamp.door;
    const loss = (lamp: boolean) => {
      const sim = lastNight();
      untilMayor(sim);
      if (lamp) sim.keepWatch({ back: true, gate: false });
      const walker = sim.enemies.find((e) => e.alive && e.type === 'shambler')!;
      // One walker held on the back doorstep, alone, for ten seconds.
      for (const e of sim.enemies) if (e !== walker && !e.def.boss) e.alive = false;
      walker.target = door;
      const before = sim.barricades[door].hp;
      for (let i = 0; i < 60 * 10; i++) {
        walker.x = ENTRIES[door].x + 0.5;
        walker.y = ENTRIES[door].y + 0.5;
        sim.step(STEP);
        for (const e of sim.enemies) if (e !== walker && !e.def.boss) e.alive = false;
      }
      return { lost: before - sim.barricades[door].hp, lit: walker.lit, lamp: sim.lampDoor };
    };
    const dark = loss(false);
    const watched = loss(true);
    expect(dark.lit).toBe(false);
    expect(dark.lamp).toBeNull();
    expect(watched.lit).toBe(true);
    expect(watched.lamp).toBe(door);
    expect(dark.lost).toBeGreaterThan(10);
    expect(watched.lost).toBeCloseTo(dark.lost * LAST_WATCH.lamp.blows, 5);
  });

  it('turns the whole lot but la Maire towards the gate while the family passes, once, then lets them come back', () => {
    const sim = lastNight();
    const mayor = untilMayor(sim);
    const gate = LANES[LAST_WATCH.passage.door][0]!;
    const lot = sim.enemies.filter((e) => e.alive && !e.def.boss);
    expect(lot.length).toBeGreaterThan(3);
    const at = new Map(lot.map((e) => [e.id, { x: e.x, y: e.y }]));
    const doors = SECTOR_IDS.map((sector) => sim.barricades[sector].hp);
    sim.keepWatch({ back: false, gate: true });
    // A second call does not start the passage again.
    for (let i = 0; i < 60 * 2; i++) sim.step(STEP);
    sim.keepWatch({ back: false, gate: true });
    for (let i = 0; i < 60 * (LAST_WATCH.passage.seconds - 2) - 2; i++) sim.step(STEP);
    for (const e of lot) {
      if (!e.alive) continue;
      const was = at.get(e.id)!;
      // Jostled at most: nobody takes a step of his own, beasts included, and every one of them faces the gate.
      expect(Math.hypot(e.x - was.x, e.y - was.y), e.type).toBeLessThan(1.5);
      expect(e.action, e.type).toBe('idle');
      const towards = Math.hypot(gate.x + 0.5 - e.x, gate.y + 0.5 - e.y);
      if (towards > 0.5) expect(e.fx * (gate.x + 0.5 - e.x) + e.fy * (gate.y + 0.5 - e.y), e.type).toBeGreaterThan(0.99 * towards);
    }
    // She keeps to her own business, so only her blows can have landed on a door.
    expect(mayor.action).not.toBe('idle');
    expect(SECTOR_IDS.filter((sector, i) => sim.barricades[sector].hp < doors[i]!).every((sector) => sector === mayor.target)).toBe(true);
    for (let i = 0; i < 60 * 4; i++) sim.step(STEP);
    expect(lot.some((e) => e.alive && e.action !== 'idle')).toBe(true);
  });

  it('stops the villagers where they stand for one blast of the whistle, and neither the beasts nor la Maire', () => {
    const sim = lastNight();
    const mayor = untilMayor(sim);
    // Make sure a beast is on the lot with them.
    const beast = sim.enemies.find((e) => e.alive && !obeysWhistle(e.type) && !e.def.boss);
    const villagers = sim.enemies.filter((e) => e.alive && obeysWhistle(e.type));
    expect(villagers.length).toBeGreaterThan(2);
    const stopped = sim.blowWhistle();
    expect(stopped).toBe(villagers.length);
    expect(sim.whistledAt).toBe(sim.time);
    const at = villagers.map((e) => [e.x, e.y]);
    const doors = SECTOR_IDS.map((sector) => sim.barricades[sector].hp);
    const beastAt = beast && [beast.x, beast.y];
    for (let i = 0; i < 60 * (LAST_WATCH.whistle.seconds - 0.5); i++) sim.step(STEP);
    villagers.forEach((e, i) => {
      if (!e.alive) return;
      // Those still walking jostle them (a cell or two in a crowd); nobody takes a step of his own (several cells).
      expect(Math.hypot(e.x - at[i]![0]!, e.y - at[i]![1]!), e.type).toBeLessThan(2);
      expect(e.action).toBe('idle');
    });
    expect(mayor.waitFor ?? 0).toBe(0);
    if (beast?.alive && beastAt && beast.action === 'walk') expect(Math.hypot(beast.x - beastAt[0]!, beast.y - beastAt[1]!)).toBeGreaterThan(0.6);
    // Whoever was gnawing a door stopped: only la Maire and the beasts still take planks off.
    expect(SECTOR_IDS.map((sector) => sim.barricades[sector].hp).some((hp, i) => hp > doors[i]!)).toBe(false);
    for (let i = 0; i < 60 * 3; i++) sim.step(STEP);
    expect(villagers.filter((e) => e.alive).every((e) => !e.waitFor)).toBe(true);
    // One blast a night.
    expect(sim.blowWhistle()).toBe(0);
    expect(villagers.filter((e) => e.alive).every((e) => !e.waitFor)).toBe(true);
  });
});

describe('what the last watch is worth', () => {
  it('is pinned: half the blows on the back door, eight seconds at the gate, six seconds of whistle, from 72 % of the night', () => {
    expect(LAST_WATCH).toEqual({
      opensAt: 0.72,
      lamp: { door: 'arriere', radius: 2.6, blows: 0.5 },
      passage: { door: 'portail', seconds: 8 },
      whistle: { seconds: 6 },
    });
  });

  it('never wins the night for a yard that was not built: with everyone watching and the whistle blown, a bare yard still falls', () => {
    for (const seed of [11, 22, 33]) {
      const sim = new NightSim(LAST_NIGHT, layout(newGame(seed), 0).yard, seed);
      let answered = false;
      for (let t = 0; t < 60 * 900 && sim.outcome === 'ongoing'; t++) {
        if (!answered && sim.progress() >= LAST_WATCH.opensAt) {
          answered = true;
          sim.keepWatch({ back: true, gate: true });
          sim.blowWhistle();
        }
        operate(sim);
        sim.step(STEP);
      }
      expect(sim.outcome, `seed ${seed}`).toBe('overrun');
    }
  });
});
