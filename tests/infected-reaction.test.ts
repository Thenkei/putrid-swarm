import { describe, expect, it } from 'vitest';
import { newGame } from '../src/core/game';
import { HIT_REACTION_SECONDS, NIGHT_STEP, NightSim, type Enemy } from '../src/core/night';
import { DefenseMotion } from '../src/render/defenses';
import { brushFence } from '../src/render/board-pressure';
import { buckle, startle } from '../src/render/infected-reaction';
import { LogReactions } from '../src/render/log-sweep';
import { groundContactAge } from '../src/render/mob-falls';

function approach() {
  const yard = newGame(42).yard;
  const sim = new NightSim(1, yard, 42);
  for (let i = 0; i < 1200 && !sim.enemies.length; ++i) sim.step(NIGHT_STEP);
  const e: Enemy = { ...sim.enemies[0]!, x: 10, y: 7, fx: 1, fy: 0, action: 'walk' };
  return { sim, e };
}

describe('how the crowd gives way', () => {
  it('looks toward a nearby fall, folds away and recovers on the same clock in either camera', () => {
    const { e } = approach();
    const body = { ...e, id: e.id + 1, x: e.x + .7, age: .25 };
    const sample = (age: number) => startle(e, [{ ...body, age }], 0, false);
    expect(sample(0)).toBeUndefined();
    const look = sample(.25)!;
    expect(look.head).toBeGreaterThan(0);
    expect(sample(.36)!.shoulder).toBeLessThan(0);
    expect(sample(.36)!.dip).toBeGreaterThan(0);
    expect(sample(1)).toBeUndefined();
    expect(startle(e, [body], 1, false)?.head).toBeCloseTo(-look.head);
    expect(startle(e, [body], 1, true)).toEqual(look);
    expect(startle(e, Array(30).fill(body), 0, false)!.head).toBeLessThanOrEqual(.39);
    expect(startle(e, [{ ...body, x: e.x + 3 }], 0, false)).toBeUndefined();
    for (const held of [{ hitFlash: .3 }, { crawlDepth: .9 }, { stunnedFor: 1 }, { nettedFor: 1 }, { shielded: true }]) {
      expect(startle({ ...e, ...held }, [body], 0, false)).toBeUndefined();
    }
  });

  it('brushes a fence in passing, without changing its health or the walker’s route', () => {
    const { sim, e } = approach();
    const fence = sim.devices.find(d => d.type === 'fence')!;
    const d = { ...fence, facing: 0 as const, x: 10, y: 7 };
    e.x = 10.5;
    e.y = 6.7;
    const sample = { time: 1, devices: [d], enemies: [e], barricades: sim.barricades };
    const before = structuredClone(sample);
    const motion = new DefenseMotion();
    motion.update(sample);
    expect(motion.shoulder(e.id)?.id).toBe(d.id);
    expect(motion.at(d.id)!.pullY).toBeGreaterThan(.1);
    expect(motion.at(d.id)!.pullX).toBe(0);
    expect(sample).toEqual(before);
    expect(brushFence({ ...e, fx: 0, fy: 1 }, [d])).toBeUndefined();
    expect(brushFence(e, [{ ...d, state: 'broken' }])).toBeUndefined();
    expect(brushFence({ ...e, nettedFor: .2 }, [d])).toBeUndefined();
    motion.update({ ...sample, time: 1.4, enemies: [] });
    expect(motion.shoulder(e.id)).toBeUndefined();
    expect(Math.abs(motion.at(d.id)!.pullY)).toBeLessThan(.001);
  });

  it('lifts both the living and the fallen with the log, then settles at the actual landing', () => {
    const { e } = approach();
    const flight = (before: Enemy, distance: number) => {
      const reactions = new LogReactions();
      const landing = { ...before, x: before.x + distance };
      reactions.release(1, [{ before, landingX: landing.x, landingY: landing.y }], .8);
      return (age: number) => {
        const body = reactions.bodies([{ ...landing, age }], 1 + age)[0]!;
        const actor = reactions.enemies([landing], 1 + age)[0]!;
        expect(actor).toMatchObject({ x: body.x, y: body.y });
        if (body.sweep) expect(actor).toMatchObject({ sweep: body.sweep });
        return body;
      };
    };
    const sample = flight(e, 1.6);
    expect(sample(0).sweep).toBeUndefined();
    expect(sample(.13).sweep!.lift).toBeGreaterThan(.11);
    expect(sample(.13).sweep!.roll).toBeGreaterThan(0);
    expect(flight(e, -1.6)(.13).sweep!.roll).toBeLessThan(0);
    expect(sample(.27).sweep!.compression).toBeGreaterThan(.08);
    expect(sample(.27).sweep!.lift).toBe(0);
    expect(sample(HIT_REACTION_SECONDS + .01).sweep).toBeUndefined();
    expect(sample(.48).x).toBe(e.x + 1.6);
    expect(flight(e, 0)(.13).sweep).toBeUndefined();
    expect(flight({ ...e, crawlDepth: 1 }, 1.6)(.13).sweep).toBeUndefined();
    expect(flight({ ...e, nettedFor: 1 }, 1.6)(.13).sweep).toBeUndefined();
  });

  it('takes weight through the knees after the recoil and raises dust when the shoulder drops', () => {
    expect(buckle('brute', 0).compression).toBe(0);
    expect(buckle('brute', .54).compression).toBeGreaterThan(.08);
    expect(buckle('runner', .54).compression).toBeGreaterThan(buckle('brute', .54).compression);
    expect(buckle('shambler', 1)).toEqual({ lean: 0, compression: 0 });
    expect(groundContactAge('runner', .46)).toBeGreaterThan(0);
    expect(groundContactAge('brute', .46)).toBeLessThan(0);
  });
});
