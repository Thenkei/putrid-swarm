import { describe, expect, it } from 'vitest';
import { ENEMIES } from '../src/core/data/enemies';
import type { Enemy } from '../src/core/night';
import { infectedStride, infectedTrait } from '../src/render/infected-stride';
import { mobCycle } from '../src/render/mob-cycles';
import { strideBeat } from '../src/render/mob-stride';

const types = ['shambler', 'runner', 'brute'] as const;

function walker(type: Enemy['type'], id = 5): Enemy {
  const def = ENEMIES[type];
  return { id, type, def, x: 9, y: 11, fx: 0, fy: 1, hp: def.hp, target: 'grange',
    action: 'walk', crawlLog: null, crawlDepth: 0, travel: 0, moveSpeed: def.speed, actionSeconds: 0,
    blowRecovery: 0, gripTarget: null, nettedFor: 0, stunnedFor: 0, hasteFor: 0, lureFor: 0, lureDevice: null,
    lit: false, shielded: false, windup: 0, cooldown: 0, hitFlash: 0, offsetX: 0, offsetY: 0,
    trampled: new Set(), boss: null, alive: true };
}

describe('individual infected strides', () => {
  it.each(types)('lets the %s favour one leg and carry an injury at the same distance', type => {
    const sample = (id: number) => {
      const e = walker(type, id);
      const swing = type === 'runner' ? 1.625 : 1.25;
      e.travel = (swing - infectedTrait(id)) * mobCycle(type)!.stride;
      const fresh = infectedStride(Object.freeze(e));
      expect(infectedStride({ ...e, x: 7, fx: -1, actionSeconds: 12 })).toEqual(fresh);
      const hurt = infectedStride({ ...e, hp: 1 });
      expect(hurt.lean).toBeGreaterThan(fresh.lean);
      return fresh;
    };
    const poses = Array.from({ length: 10 }, (_, i) => sample(i + 1));
    const range = (key: 'phase' | 'lean') => {
      const values = poses.map(p => p[key]);
      return Math.max(...values) - Math.min(...values);
    };
    expect(range('phase')).toBeGreaterThan(.005);
    expect(range('lean')).toBeGreaterThan(.04);
  });

  it.each(types)('keeps every %s landing on the audible beat through missteps and recovery', type => {
    const stride = mobCycle(type)!.stride;
    for (const id of [1, 5, 12, 72]) {
      const e = walker(type, id);
      e.hp = 1;
      const contact = type === 'runner' ? .375 : 0;
      let trips = 0, lastTrip = -Infinity, tripping = false;
      let last = -Infinity, minAdvance = Infinity, maxDrive = 0;
      for (let i = 0; i <= 24 * 128; i++) {
        const cycle = 1 + contact + i / 128;
        e.travel = (cycle - infectedTrait(id)) * stride;
        const pose = infectedStride(e);
        const audibleCycle = e.travel / stride + infectedTrait(id);
        const advanced = Math.floor(audibleCycle) + pose.phase;
        minAdvance = Math.min(minAdvance, advanced - last);
        last = advanced;
        maxDrive = Math.max(maxDrive, Math.abs(pose.drive));
        if (pose.stumble > 0 && !tripping) {
          expect(cycle - lastTrip).toBeGreaterThan(2);
          lastTrip = cycle;
          trips++;
        }
        tripping = pose.stumble > 0;
        if (i % 64 === 0) {
          expect(pose.phase).toBe(audibleCycle % 1);
          expect(pose.drive).toBe(0);
          const step = (offset: number) => strideBeat(type,
            infectedStride({ ...e, travel: e.travel + offset }).phase)!.step;
          expect(step(-1e-6)).toBeGreaterThan(.99);
          expect(step(1e-6)).toBeLessThan(.01);
        }
      }
      expect(minAdvance).toBeGreaterThan(0);
      expect(maxDrive).toBeLessThan(.035);
      expect(trips).toBeGreaterThanOrEqual(2);
      expect(trips).toBeLessThanOrEqual(5);
    }
  });

  it.each(types)('lets the %s knee give, then carries the head back over the next boot', type => {
    const e = walker(type);
    const stride = mobCycle(type)!.stride;
    const pose = (cycle: number) => infectedStride({ ...e, travel: (cycle - infectedTrait(e.id)) * stride });
    const contact = type === 'runner' ? .375 : 0;
    const landing = Array.from({ length: 20 }, (_, i) => 1 + contact + i / 2)
      .find(cycle => pose(cycle).stumble > .3)!;
    // The following cycle is clear. Compare the same boot at the same instant.
    expect(pose(landing).lean).toBeGreaterThan(pose(landing + 1).lean);
    expect(pose(landing).twist).toBeLessThan(pose(landing + 1).twist);
    expect(pose(landing + .08).dip).toBeGreaterThan(pose(landing + 1.08).dip);
    expect(pose(landing + .27).lean).toBeLessThan(pose(landing + 1.27).lean);
    expect(pose(landing + .5).lean).toBeCloseTo(pose(landing + 1.5).lean);
  });

  it('leaves holds, combat cues, the Chief’s file, bosses and animals alone', () => {
    const e = walker('runner');
    const holds: Partial<Enemy>[] = [
      { action: 'idle' }, { action: 'attack' }, { nettedFor: 1 }, { stunnedFor: 1 }, { hitFlash: .12 },
      { crawlDepth: .01 }, { waitFor: 3 }, { fileRank: 1, shielded: true }, { lureDevice: 1 },
      { burst: { stage: 'running', left: 1, entry: 'grange' } },
    ];
    for (const actor of [walker('dog'), walker('chief'), ...holds.map(hold => ({ ...e, ...hold }))]) {
      const phase = infectedTrait(actor.id);
      expect(infectedStride(actor)).toEqual({ phase, lean: 0, dip: 0, drive: 0, twist: 0, stumble: 0 });
    }
  });
});
