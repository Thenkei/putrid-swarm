import { describe, expect, it } from 'vitest';
import { aimCell } from '../src/render/yard-aim';
import type { View } from '../src/render/projection';

const press = { x: 660, y: 450 };
const origin = { x: 10, y: 16 };

describe('touch loupe over the yard', () => {
  for (const rot of [0, 1] as const) {
    for (const zoom of [.62, .69, 1.5]) {
      it(`keeps the first cell under a shaky finger at rotation ${rot}, zoom ${zoom}`, () => {
        const view: View = { x: 292, y: 56, w: 976, h: 652, cx: 9.5, cy: 12, zoom, rot };
        for (const scale of [.2, .4, .75, 1, 1.5]) {
          const aim = (dx: number, dy: number) => aimCell(view, origin, press,
            { x: press.x + dx / scale, y: press.y + dy / scale }, scale);
          for (let i = 0; i < 32; i++) {
            const angle = Math.PI * i / 16;
            expect(aim(5 * Math.cos(angle), 5 * Math.sin(angle))).toEqual(origin);
          }
          // Gestures follow screen diagonals, not the original camera's axes.
          const step = Math.max(26, zoom * 64 * scale);
          const sign = rot === 0 ? 1 : -1;
          expect(aim(step, step / 2)).toEqual({ x: origin.x + sign, y: origin.y });
          expect(aim(-step, step / 2)).toEqual({ x: origin.x, y: origin.y + sign });
          expect(aim(0, -step)).toEqual({ x: origin.x - sign, y: origin.y - sign });
        }
      });
    }
  }
});
