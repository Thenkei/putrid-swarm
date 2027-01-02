import { beforeEach, describe, expect, it, vi } from 'vitest';
import { recorder } from './canvas';

const motion = vi.hoisted(() => ({ calm: false }));
vi.mock('../src/engine/motion', () => ({ calmMotion: () => motion.calm }));

import { drawLance, LANCE_SECONDS, lanceLight, SPITS_AT, type LanceFire } from '../src/render/lance-flame';

const FIRES: readonly LanceFire[] = ['crown', 'pilot', 'spit'];
const seconds = (fire: LanceFire) => Array.from({ length: Math.ceil(LANCE_SECONDS[fire] * 60) }, (_, i) => i / 60);

describe('the lance tried at midday', () => {
  beforeEach(() => { motion.calm = false; });

  it.each(FIRES)('draws the %s from the match to the last smoke, and gives the canvas back as it was', fire => {
    for (const at of seconds(fire)) {
      const { ctx, depth } = recorder();
      drawLance(ctx, fire, at);
      expect(depth(), `${fire} at ${at}`).toBe(0);
    }
  });

  it.each(FIRES)('leaves the painting alone before and after the %s', fire => {
    for (const at of [-1, 0, LANCE_SECONDS[fire], LANCE_SECONDS[fire] + 1]) {
      const { ctx, log } = recorder();
      drawLance(ctx, fire, at);
      expect(log).toEqual([]);
      expect(lanceLight(fire, at)).toBeCloseTo(0, 2);
    }
  });

  it('coughs twice before it spits, and the spit lights the room more than a cough', () => {
    const light = seconds('spit').map(at => lanceLight('spit', at));
    const before = light.slice(0, Math.floor(SPITS_AT * 60));
    const peaks = before.filter((level, i) => i > 0 && level > before[i - 1]! && level >= (before[i + 1] ?? 0) && level > .2);
    expect(peaks.length).toBeGreaterThanOrEqual(2);
    expect(lanceLight('spit', SPITS_AT - .02)).toBeLessThan(.05);
    expect(Math.max(...light.slice(before.length))).toBeGreaterThan(1.5 * Math.max(...before));
  });

  it('burns without a break once it spits, until the dial is turned back', () => {
    for (let at = SPITS_AT + .1; at < 2.3; at += 1 / 60) expect(lanceLight('spit', at), `at ${at}`).toBeGreaterThan(.6);
  });
});
