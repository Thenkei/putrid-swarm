import { describe, expect, it } from 'vitest';
import { BOSS_NIGHT } from '../src/core/data/locations';
import { ENEMIES } from '../src/core/data/enemies';
import { NIGHTS, PACING } from '../src/core/data/waves';
import { EBB_FLAG, afterEbbLine, ebbLine, keepEbbHeard } from '../src/core/ebb-lines';
import { newGame } from '../src/core/game';
import { NightSim, type SimEvent } from '../src/core/night';
import { LINES } from '../src/engine/voice';
import { en } from '../src/i18n/en';
import { fr } from '../src/i18n/fr';
import { layout, operateDesk } from './operator';

const STEP = 1 / 60;
type Logged = SimEvent & { readonly at: number };

function play(sim: NightSim): Logged[] {
  const log: Logged[] = [];
  for (let i = 0; i < 60 * 900 && sim.outcome === 'ongoing'; i++) {
    operateDesk(sim);
    sim.step(STEP);
    for (const event of sim.drainEvents()) log.push({ ...event, at: sim.time });
  }
  return log;
}

describe('Hugo on the ebb', () => {
  it('works the rule out over the first three ebbs of a run, then keeps to one remark a night', () => {
    let flags: Record<string, number> = {};
    const heard: (string | null)[] = [];
    for (let i = 0; i < 3; i++) {
      const line = ebbLine(flags, false)!;
      heard.push(line);
      flags = afterEbbLine(flags, line);
    }
    expect(heard).toEqual(['vo_ebb_1', 'vo_ebb_2', 'vo_ebb_3']);
    expect(flags[EBB_FLAG]).toBe(3);
    expect(ebbLine(flags, false)).toBe('ebbAgain');
    expect(ebbLine(flags, true)).toBeNull();
    expect(afterEbbLine(flags, 'ebbAgain')).toBe(flags);
    // An older save has no flag: nothing heard yet.
    expect(ebbLine({}, true)).toBe('vo_ebb_1');
  });

  it('keeps what was heard when a lost night is played again from its evening', () => {
    const evening = { ...newGame(1), flags: { [EBB_FLAG]: 1 } };
    expect(keepEbbHeard(evening, { flags: { [EBB_FLAG]: 3 } }).flags[EBB_FLAG]).toBe(3);
    expect(keepEbbHeard(evening, { flags: {} })).toBe(evening);
  });

  it('has every line in both languages, and a pool of several for the remark that comes back', () => {
    for (const id of ['vo_ebb_1', 'vo_ebb_2', 'vo_ebb_3', ...LINES.ebbAgain] as const) {
      expect(fr.voice[id]).toBeTruthy();
      expect(en.voice[id]).toBeTruthy();
    }
    expect(LINES.ebbAgain.length).toBeGreaterThanOrEqual(3);
  });

  it('never says they come back more numerous: on some nights the next wave is not bigger', () => {
    const bodies = NIGHTS.map((night) => night.waves.map((w) => w.groups.reduce((n, g) => n + (ENEMIES[g.type].boss ? 0 : g.count), 0)));
    expect(bodies.some((waves) => waves.some((n, i) => i > 0 && n <= waves[i - 1]!))).toBe(true);
    for (const id of LINES.ebbAgain) expect(fr.voice[id]).not.toMatch(/nombreux/);
  });

  it('marks each ebb once, with the few that turn back, and a breath or the next wave after it', () => {
    for (const night of [3, 5, 7]) {
      const log = play(new NightSim(night, layout(newGame(11), 4).yard, 11));
      const waves = log.filter((e) => e.type === 'wave').map((e) => e.at);
      const ebbs = log.filter((e): e is Logged & { type: 'ebb'; count: number } => e.type === 'ebb');
      expect(ebbs.length).toBeGreaterThan(0);
      for (const ebb of ebbs) {
        expect(ebb.count).toBeGreaterThan(0);
        expect(ebb.count).toBeLessThanOrEqual(PACING.stragglers);
        // Never in the last wave: an ebb always has a wave after it, so « Ils reviennent toujours avec les autres » holds.
        const next = waves.find((at) => at > ebb.at);
        expect(next).toBeDefined();
        expect(ebbs.filter((other) => other.at > ebb.at && other.at < next!)).toHaveLength(0);
      }
    }
  });
});

describe('la Maire campaigns for as long as an assault is on', () => {
  const speechesOn = (sim: NightSim) => {
    let arrived: number | null = null;
    let breathing = false;
    const speeches: { at: number; breathing: boolean }[] = [];
    for (let i = 0; i < 60 * 400 && sim.outcome === 'ongoing'; i++) {
      operateDesk(sim);
      sim.step(STEP);
      for (const e of sim.drainEvents()) {
        if (e.type === 'boss_spawn' && e.boss === 'mayor') arrived = sim.time;
        if (e.type === 'breath') breathing = true;
        if (e.type === 'stir' || e.type === 'wave') breathing = false;
        if (e.type === 'telegraph' && e.kind === 'speech') speeches.push({ at: sim.time, breathing });
      }
    }
    return { arrived: arrived!, speeches };
  };

  it('makes her first speech once her six seconds of grace are over, and never speaks in a breath', () => {
    const { arrived, speeches } = speechesOn(new NightSim(BOSS_NIGHT.mayor, layout(newGame(11), 5).yard, 11));
    expect(speeches[0]!.at - arrived).toBeCloseTo(PACING.arrivalGrace, 1);
    expect(speeches.length).toBeGreaterThan(2);
    expect(speeches.some((s) => s.breathing)).toBe(false);
  });

  it('speaks every 16 s while the assault goes on, her own wave’s arrivals over or not', () => {
    // Doors nothing can break and no trap: the assault never ebbs, so nothing but the campaign sets her pace.
    const doors = { hp: 1e9, level: 1 } as const;
    const fortress = { ...newGame(5).yard, devices: [], barricades: { portail: doors, grange: doors, arriere: doors, verger: doors } };
    const { arrived, speeches } = speechesOn(new NightSim(BOSS_NIGHT.mayor, fortress, 5));
    expect(speeches[0]!.at - arrived).toBeCloseTo(PACING.arrivalGrace, 1);
    const gaps = speeches.slice(1, 6).map((s, i) => s.at - speeches[i]!.at);
    expect(gaps).toHaveLength(5);
    for (const gap of gaps) expect(gap).toBeCloseTo(16 + ENEMIES.mayor.windupSeconds, 0);
  });
});
