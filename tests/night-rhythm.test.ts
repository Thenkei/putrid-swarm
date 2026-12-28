import { describe, expect, it } from 'vitest';
import { BOSS_NIGHT } from '../src/core/data/locations';
import { ENEMIES } from '../src/core/data/enemies';
import { LAST_NIGHT, NIGHTS, NIGHT_LEAD_IN, PACING, planForNight } from '../src/core/data/waves';
import { MOON_NIGHT, MOON_WAVE } from '../src/core/epics';
import { newGame } from '../src/core/game';
import { ENTRIES } from '../src/core/map';
import { NightSim, type SimEvent } from '../src/core/night';
import { ORCHARD } from '../src/core/orchard';
import { RADIO } from '../src/core/radio';
import { SECTOR_IDS, type NeighborId, type YardState } from '../src/core/types';
import { layout, operateDesk } from './operator';

const STEP = 1 / 60;
type Logged = SimEvent & { readonly at: number; readonly atDoor: number };

/**
 * Plays a night with the desk-bound bot, logging every event with its time and how many stood at a door then;
 * `doors` collects every step on which someone stood at a door.
 */
function play(sim: NightSim, opts: { seconds?: number; bot?: boolean; doors?: number[]; until?: (sim: NightSim, log: readonly Logged[]) => boolean } = {}): Logged[] {
  const log: Logged[] = [];
  for (let i = 0; i < 60 * (opts.seconds ?? 900) && sim.outcome === 'ongoing'; i++) {
    if (opts.bot !== false) operateDesk(sim);
    sim.step(STEP);
    const atDoor = SECTOR_IDS.reduce((n, sector) => n + sim.threat(sector).atDoor, 0);
    if (atDoor > 0) opts.doors?.push(sim.time);
    for (const event of sim.drainEvents()) log.push({ ...event, at: sim.time, atDoor });
    if (opts.until?.(sim, log)) break;
  }
  return log;
}

const fortress = (seed: number): YardState => {
  const doors = { hp: 1e9, level: 1 } as const;
  return { ...newGame(seed).yard, devices: [], barricades: { portail: doors, grange: doors, arriere: doors, verger: doors } };
};

const NEIGHBOURS = Object.entries(BOSS_NIGHT) as [NeighborId, number][];
const pending = (sim: NightSim) => (sim as unknown as { pending: { type: string; time: number }[] }).pending;

describe('a night is assaults and the breaths between them', () => {
  it('opens on a quiet dusk: the first wave comes when it is over, and the desk is told how long is left', () => {
    const sim = new NightSim(3, layout(newGame(5), 3).yard, 5);
    expect(sim.calm()).toEqual({ next: 1, left: NIGHT_LEAD_IN });
    const log = play(sim, { until: (_, l) => l.some((e) => e.type === 'wave') });
    expect(log.find((e) => e.type === 'wave')?.at).toBeCloseTo(NIGHT_LEAD_IN, 1);
    expect(log.some((e) => e.type === 'spawn' && e.at < NIGHT_LEAD_IN - STEP)).toBe(false);
  });

  it.each(NIGHTS.map((_, i) => i + 1))('gives every gap of night %i a full breath on a yard that holds: nobody at a door, nothing coming', (night) => {
    const plan = planForNight(night);
    const doors: number[] = [];
    const log = play(new NightSim(night, layout(newGame(11), 5).yard, 11), { doors });
    const waves = log.filter((e) => e.type === 'wave');
    expect(waves).toHaveLength(plan.waves.length);
    for (const wave of waves.slice(1)) {
      const breath = [...log].reverse().find((e) => e.type === 'breath' && e.at <= wave.at);
      expect(breath, `breath before wave ${'index' in wave ? wave.index : ''}`).toBeDefined();
      expect(wave.at - breath!.at).toBeGreaterThanOrEqual(plan.breath - STEP);
      const inside = log.filter((e) => e.at > breath!.at && e.at < wave.at);
      expect(inside.some((e) => e.type === 'spawn' || e.type === 'stir')).toBe(false);
      expect(doors.some((t) => t > breath!.at && t < wave.at)).toBe(false);
    }
  });

  it('sends the next wave on the hold when the yard never settles, with no breath before it', () => {
    const sim = new NightSim(2, fortress(3), 3);
    const plan = planForNight(2);
    let lastSpawn = 0;
    const log = play(sim, { bot: false, until: (_, l) => l.filter((e) => e.type === 'wave').length >= 2 });
    for (const e of log) if (e.type === 'spawn' && e.at < log.filter((w) => w.type === 'wave')[1]!.at) lastSpawn = e.at;
    const second = log.filter((e) => e.type === 'wave')[1]!;
    expect(second.at - lastSpawn).toBeCloseTo(plan.hold, 1);
    expect(log.some((e) => e.type === 'breath')).toBe(false);
  });

  it('sends the last few of a spent wave back to the hedge: they leave the lot unharmed, and the breath runs as they go', () => {
    const sim = new NightSim(1, fortress(4), 4);
    // The first wave is three villagers against doors that never give: they stand there, then go home.
    expect(planForNight(1).waves[0]!.groups.reduce((n, g) => n + g.count, 0)).toBeLessThanOrEqual(PACING.stragglers);
    const log = play(sim, { bot: false, until: (_, l) => l.some((e) => e.type === 'wave' && e.index === 2) });
    const lastSpawn = log.filter((e) => e.type === 'spawn').at(-2)!.at;
    const breath = log.find((e) => e.type === 'breath')!;
    expect(breath.at - lastSpawn).toBeGreaterThanOrEqual(PACING.ebbAfter);
    expect(breath.atDoor).toBe(0);
    expect(log.some((e) => e.type === 'enemy_dead')).toBe(false);
    expect(sim.enemies.filter((e) => e.alive && e.ebb)).toHaveLength(0);
    expect(sim.report().houseDamage).toBe(0);
  });

  it('starts the breath at once when the wave is all dead', () => {
    const sim = new NightSim(1, layout(newGame(6), 6).yard, 6);
    const log = play(sim, { until: (_, l) => l.some((e) => e.type === 'breath') });
    const breath = log.find((e) => e.type === 'breath')!;
    const lastDeath = log.filter((e) => e.type === 'enemy_dead').at(-1)!;
    expect(breath.at - lastDeath.at).toBeLessThan(0.1);
  });

  it('plays the same night twice for the same seed and the same presses', () => {
    const trace = () => play(new NightSim(6, layout(newGame(21), 3).yard, 21)).filter((e) => e.type !== 'enemy_hit').map((e) => `${e.at.toFixed(4)}:${e.type}`);
    expect(trace()).toEqual(trace());
  });

  it('keeps the desk clock moving forward to dawn: never back, never standing still', () => {
    const sim = new NightSim(4, fortress(2), 2);
    let last = sim.progress();
    let steps = 0;
    while (sim.outcome === 'ongoing' && steps++ < 60 * 900) {
      sim.step(STEP);
      if (sim.outcome !== 'ongoing') break;
      const now = sim.progress();
      expect(now).toBeGreaterThan(last);
      last = now;
    }
    expect(sim.outcome).toBe('survived');
    expect(sim.time).toBeGreaterThanOrEqual(sim.dawnAt);
    expect(last).toBeGreaterThan(0.99);
  });
});

describe('the neighbour comes in during his wave', () => {
  it.each(NEIGHBOURS)('%s: never on the first frame of his wave, and only once its first pack is at work or he has waited enough', (boss, night) => {
    const plan = planForNight(night);
    const waveOf = plan.waves.findIndex((w) => w.groups.some((g) => g.type === boss)) + 1;
    const delay = plan.waves[waveOf - 1]!.groups.find((g) => g.type === boss)!.delay;
    const log = play(new NightSim(night, layout(newGame(11), 3).yard, 11));
    const wave = log.find((e) => e.type === 'wave' && e.index === waveOf)!;
    const arrival = log.find((e) => e.type === 'boss_spawn')!;
    expect(arrival.at - wave.at).toBeGreaterThanOrEqual(Math.max(delay, 1) - STEP);
    const engaged = log.some((e) => e.at > wave.at && e.at <= arrival.at && (e.type === 'trigger' || e.type === 'barricade_hit'));
    expect(engaged || arrival.at - wave.at >= delay + PACING.engageWait - STEP).toBe(true);
  });

  it.each(NEIGHBOURS)('%s: does nothing of his own in his first seconds on the lot', (boss, night) => {
    const sim = new NightSim(night, layout(newGame(11), 3).yard, 11);
    let id = -1;
    const log = play(sim, { until: (s) => { if (id < 0) id = s.enemies.find((e) => e.def.boss)?.id ?? -1; return false; } });
    const arrival = log.find((e) => e.type === 'boss_spawn')!;
    const own = log.filter((e) => (e.type === 'telegraph' && e.enemyId === id) || e.type === 'registered_letter' || e.type === 'reinforcements');
    expect(own.length).toBeGreaterThan(0);
    expect(own[0]!.at - arrival.at).toBeGreaterThanOrEqual(PACING.arrivalGrace - STEP);
  });

  it.each(NEIGHBOURS)('%s: the packs of his wave due after him come in after him', (boss, night) => {
    const plan = planForNight(night);
    const wave = plan.waves.find((w) => w.groups.some((g) => g.type === boss))!;
    const delay = wave.groups.find((g) => g.type === boss)!.delay;
    expect(wave.groups.some((g) => g.delay > delay && !ENEMIES[g.type].boss)).toBe(true);
    expect(wave.groups.some((g) => g.delay < delay)).toBe(true);
    const log = play(new NightSim(night, layout(newGame(11), 3).yard, 11));
    const arrival = log.find((e) => e.type === 'boss_spawn')!;
    expect(log.some((e) => e.type === 'spawn' && e.at > arrival.at)).toBe(true);
  });

  it('waits at the edge while Hugo is in the house, and comes once he is back at the desk', () => {
    // Doors that hold the crowd he comes behind: nobody is in the house before the intruder set down below.
    const door = { level: 1 as const, hp: 9999 };
    const sim = new NightSim(BOSS_NIGHT.mower, { ...layout(newGame(8), 3).yard, barricades: { portail: door, grange: door, arriere: door, verger: door } }, 8);
    play(sim, { until: (s) => s.waveIndex === 3 });
    const due = pending(sim).find((p) => p.type === 'mower')!.time;
    play(sim, { until: (s) => s.time >= due - 0.05 });
    // An intruder through the orchard door just as he is due.
    const actor = sim.enemies.find((e) => !e.def.boss && e.alive)!;
    sim.barricades.verger.hp = 0;
    const { x, y } = ENTRIES.verger;
    const intruder = { ...actor, id: 9000, target: 'verger' as const, x: x + 0.5, y: y + 0.5, nettedFor: 0, stunnedFor: 0, lureDevice: null, lureFor: 0 };
    delete intruder.ebb;
    sim.enemies.push(intruder);
    const log = play(sim, { until: (_, l) => l.some((e) => e.type === 'boss_spawn') });
    const away = log.find((e) => e.type === 'house_defense')!;
    const back = log.find((e) => e.type === 'desk_return')!;
    const arrival = log.find((e) => e.type === 'boss_spawn')!;
    expect(away.at).toBeLessThan(arrival.at);
    expect(arrival.at).toBeGreaterThanOrEqual(back.at);
  });

  it('waits a moment after a door gives way, but not for long', () => {
    const sim = new NightSim(BOSS_NIGHT.mayor, layout(newGame(8), 4).yard, 8);
    play(sim, { until: (s) => s.waveIndex === 2 });
    const due = pending(sim).find((p) => p.type === 'mayor')!.time;
    play(sim, { until: (s) => s.time >= due - 0.05 });
    const breach = sim.time;
    (sim as unknown as { lastBreachAt: number; engaged: boolean }).lastBreachAt = breach;
    (sim as unknown as { engaged: boolean }).engaged = true;
    const arrival = play(sim, { until: (_, l) => l.some((e) => e.type === 'boss_spawn') }).find((e) => e.type === 'boss_spawn')!;
    expect(arrival.at - breach).toBeGreaterThanOrEqual(PACING.breachQuiet - STEP);
    expect(arrival.at - breach).toBeLessThan(PACING.breachQuiet + 0.1);
  });

  it('draws back off the doorstep while the yard breathes, and the breath waits for him to be off it', () => {
    const sim = new NightSim(BOSS_NIGHT.mayor, layout(newGame(11), 3).yard, 11);
    let held = 0;
    let breathing = false;
    for (let i = 0; i < 60 * 900 && sim.outcome === 'ongoing'; i++) {
      operateDesk(sim);
      sim.step(STEP);
      for (const e of sim.drainEvents()) {
        if (e.type === 'breath') breathing = true;
        if (e.type === 'stir' || e.type === 'wave') breathing = false;
      }
      const mayor = sim.enemies.find((e) => e.alive && e.type === 'mayor');
      if (breathing && mayor) {
        held++;
        expect(SECTOR_IDS.some((s) => sim.threat(s).bossAtDoor)).toBe(false);
      }
    }
    expect(held).toBeGreaterThan(60);
  });
});

describe('the week', () => {
  it('breathes less, sends more waves, and keeps the last wave the heaviest as it goes on', () => {
    const breaths = NIGHTS.map((n) => n.breath);
    for (let i = 1; i < breaths.length; i++) expect(breaths[i]!).toBeLessThan(breaths[i - 1]!);
    const counts = NIGHTS.map((n) => n.waves.length);
    for (let i = 1; i < counts.length; i++) expect(counts[i]!).toBeGreaterThanOrEqual(counts[i - 1]!);
    expect(counts[LAST_NIGHT - 1]!).toBeGreaterThan(counts[0]!);
    for (const night of NIGHTS) {
      const bodies = night.waves.map((w) => w.groups.reduce((n, g) => n + (ENEMIES[g.type].boss ? 0 : g.count), 0));
      expect(bodies.at(-1)).toBe(Math.max(...bodies));
      expect(bodies[0]).toBeLessThan(bodies.at(-1)!);
      expect(night.hold).toBeGreaterThan(night.breath + PACING.ebbAfter);
    }
  });

  it('keeps the story where it says the waves are', () => {
    const waveOf = (night: number, type: string) => planForNight(night).waves.findIndex((w) => w.groups.some((g) => g.type === type)) + 1;
    // The orchard camera goes in the wave before the Mower's, and he is the finale.
    expect(waveOf(2, 'mower')).toBe(planForNight(2).waves.length);
    expect(ORCHARD.wave).toBe(waveOf(2, 'mower') - 1);
    // Gérard returns in the third wave with his hoist.
    expect(waveOf(4, 'mechanic')).toBe(3);
    // The full-moon pursuit is the second wave; the Chief and his column come afterwards.
    expect(waveOf(MOON_NIGHT, 'chief')).toBe(MOON_WAVE + 1);
    // La Maire comes early on the last night, and the bitten camper turns at a wave that comes.
    expect(waveOf(LAST_NIGHT, 'mayor')).toBe(2);
    expect(RADIO.ally.turnWave).toBeLessThanOrEqual(planForNight(LAST_NIGHT).waves.length);
  });
});
