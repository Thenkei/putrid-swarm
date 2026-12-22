import { describe, expect, it } from 'vitest';
import { ENEMIES } from '../src/core/data/enemies';
import { newGame } from '../src/core/game';
import { type Enemy, NightSim } from '../src/core/night';
import { THRESHOLDS } from '../src/house-layout';
import { DefenseMotion } from '../src/render/defenses';
import { cameraView } from '../src/render/projection';
import { NightTreads } from '../src/scenes/yard-audio';

const view = cameraView('portail', { x: 12, y: 54, w: 884, h: 497 }, 1.22);

function pressure(type: keyof typeof ENEMIES = 'shambler') {
  const sim = new NightSim(1, newGame(42).yard, 42);
  while (!sim.enemies.length && sim.time < 20) sim.step(1 / 60);
  const attacker: Enemy = { ...sim.enemies[0]!, type, def: ENEMIES[type], x: 10.5, y: 14, fx: 0, fy: -1,
    action: 'attack', gripTarget: 'portail' };
  sim.enemies.splice(0, sim.enemies.length, attacker);
  const motion = new DefenseMotion(), mic = new NightTreads();
  function tick(seconds: number, lens = view) {
    sim.time = seconds;
    for (const e of sim.enemies) e.actionSeconds = seconds;
    motion.update(sim);
    mic.sample(sim.enemies, 'portail');
    return mic.strain(sim, 'portail', lens, motion);
  }
  const listen = (fps = 60) => Array.from({ length: fps }, (_, i) => tick(i / fps)).filter(cue => cue !== undefined);
  return { sim, attacker, motion, mic, tick, listen };
}

describe('wood under the hands and jaws of the infected', () => {
  it('uses the moving door plank, with one lower and louder creak for a group', () => {
    const solo = pressure(), crowd = pressure();
    crowd.sim.enemies.push({ ...crowd.attacker, id: 89 });
    const single = solo.listen(), together = crowd.listen(30);
    expect(single).toHaveLength(1);
    expect(together).toHaveLength(1);
    expect(together[0]).toMatchObject({ sound: 'rail_creak', source: { x: THRESHOLDS.portail.gx, y: THRESHOLDS.portail.gy } });
    expect(together[0]!.level).toBeGreaterThan(single[0]!.level);
    expect(together[0]!.rate).toBeLessThan(single[0]!.rate);
    expect(pressure('dog').listen()[0]!.level).toBeLessThan(single[0]!.level);
    expect(pressure('brute').listen()[0]!.level).toBeGreaterThan(single[0]!.level);
  });

  it('waits for the rail to release and another cycle to pass before sounding again', () => {
    const { tick } = pressure();
    const cues = [];
    for (let frame = 0; frame < 60 * 3; frame++) {
      if (tick(frame / 60)) cues.push(frame);
      expect(tick(frame / 60)).toBeUndefined();
    }
    expect(cues).toHaveLength(2);
    expect(cues[1]! - cues[0]!).toBeGreaterThanOrEqual(99);
  });

  it('sums opposing hands on a fence and suppresses broken planks, stuns and announced blows', () => {
    const { sim, attacker, listen } = pressure();
    const fence = sim.devices.find(d => d.type === 'fence' && d.x === 9)!;
    attacker.gripTarget = fence.id;
    expect(listen()[0]?.source).toEqual({ x: fence.x + .5, y: fence.y + .5 });
    const opposed = pressure();
    opposed.attacker.gripTarget = fence.id;
    opposed.sim.enemies.push({ ...opposed.attacker, fy: 1 });
    expect(opposed.listen()).toEqual([]);
    const broken = pressure();
    broken.sim.barricades.portail.hp = 0;
    expect(broken.listen()).toEqual([]);
    const stunned = pressure();
    stunned.attacker.stunnedFor = 1;
    expect(stunned.listen()).toEqual([]);
    expect(pressure('boar').listen()).toEqual([]);
    expect(pressure('mechanic').listen()).toEqual([]);
  });

  it('never locates pressure in snow or offscreen and cannot replay a peak on return', () => {
    const lost = pressure();
    lost.sim.cameraLost = 'portail';
    expect(lost.listen()).toEqual([]);
    const { tick, mic } = pressure();
    tick(0);
    expect(tick(.41, { ...view, cx: 50 })).toBeUndefined();
    expect(tick(.47)).toBeUndefined();
    expect(tick(.52)).toBeUndefined();
    tick(.95);
    mic.reset();
    expect(tick(1.37)).toBeUndefined();
    expect(tick(1.45)).toBeUndefined();
  });
});
