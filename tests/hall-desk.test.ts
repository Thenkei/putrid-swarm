import { describe, expect, it } from 'vitest';
import { levelAt, needleTip } from '../src/scenes/hall-desk';

// The three slots and the three dials of the mixing desk, in pixels of its painting (tools/dance-hall.py).
const SLOTS = [[[542, 606], [434, 492]], [[744, 540], [633, 438]], [[953, 488], [849, 390]]] as const;

describe('the painted mixing desk', () => {
  it('reads a level off the slot the hand is on, wherever the hand strays beside it', () => {
    SLOTS.forEach(([low, high], i) => {
      const dx = high[0] - low[0], dy = high[1] - low[1];
      for (let level = 0; level <= 5; level++) {
        const x = low[0] + dx * level / 5, y = low[1] + dy * level / 5;
        expect(levelAt(i, x, y)).toBeCloseTo(level);
        expect(levelAt(i, x - dy * .3, y + dx * .3)).toBeCloseTo(level);
      }
    });
  });

  it('swings each needle to the right, from its rest to the end of the red, without ever going back', () => {
    for (const i of [0, 1, 2]) {
      const across = Array.from({ length: 21 }, (_, n) => needleTip(i, n / 20)[0]);
      across.slice(1).forEach((x, n) => expect(x).toBeGreaterThan(across[n]!));
      const middle = needleTip(i, .5)[1];
      expect(middle).toBeLessThan(needleTip(i, 0)[1]);
      expect(middle).toBeLessThan(needleTip(i, 1)[1]);
    }
  });
});
