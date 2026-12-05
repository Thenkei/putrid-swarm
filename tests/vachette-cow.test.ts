import sharp from 'sharp';
import { beforeAll, describe, expect, it } from 'vitest';
import { COURSE } from '../src/core/fairground';
import LAYOUT from '../src/render/vachette-cow.json';
import { COW_STILL, COW_WIDTH, CowWalk } from '../src/render/vachette-cow';

const PER_PX = COW_WIDTH / LAYOUT.cel.w;
const STRIDE = LAYOUT.steps.reduce((sum, step) => sum + step, 0);
const HALTS = new Set(LAYOUT.halts.flatMap(halt => halt.cels));

/** Runs the heifer behind a marker for `seconds`, at 60 frames a second, and returns what was shown. */
function follow(walk: CowWalk, seconds: number, marker: (t: number) => { at: number; speed: number }) {
  const frames = [walk.frame()];
  for (let i = 1; i <= Math.round(seconds * 60); i++) {
    const { at, speed } = marker(i / 60);
    walk.update(1 / 60, at, speed);
    frames.push(walk.frame());
  }
  return frames;
}

describe('the heifer of la Vachette', () => {
  it('walks on even steps: no cel of her stride carries her twice as far as another', () => {
    const mean = STRIDE / LAYOUT.walk;
    for (const step of LAYOUT.steps) expect(Math.abs(step - mean) / mean).toBeLessThan(0.3);
  });

  it('moves from one walk cel to the next by exactly the step its planted hooves need', () => {
    const gate = COURSE[1];
    const walk = new CowWalk(gate.from);
    const speed = (gate.to - gate.from) / gate.seconds;
    const frames = follow(walk, gate.seconds, t => ({ at: gate.from + speed * t, speed }));
    let changes = 0;
    for (let i = 1; i < frames.length; i++) {
      const [before, after] = [frames[i - 1]!, frames[i]!];
      if (before.cel === after.cel) {
        // Within a cel the picture holds still on the ground, whatever the marker does.
        expect(after.x).toBe(before.x);
      } else if (!HALTS.has(before.cel) && !HALTS.has(after.cel)) {
        expect(after.cel).toBe((before.cel + 1) % LAYOUT.walk);
        expect(after.x - before.x).toBeCloseTo(LAYOUT.steps[before.cel]! * PER_PX, 6);
        changes++;
      }
    }
    // A gate's length is several strides: the legs went round, they did not slide.
    expect(changes).toBeGreaterThan(2 * LAYOUT.walk);
    expect(Math.abs(walk.at - gate.to)).toBeLessThan(1.5);
  });

  it('stands before the course starts and lifts a hoof on the very frame the marker sets off', () => {
    const walk = new CowWalk(COURSE[0].from);
    expect(walk.frame()).toEqual({ cel: COW_STILL, x: COURSE[0].from });
    walk.update(0, COURSE[0].from + 0.01, 12);
    expect(walk.frame().cel).toBe(LAYOUT.halts[0]!.cels[0]);
  });

  it('walks on to the marker when it is set further on, halts near it and never steps back', () => {
    const walk = new CowWalk(30);
    const frames = follow(walk, 4, () => ({ at: 56, speed: 0 }));
    for (let i = 1; i < frames.length; i++) expect(frames[i]!.x).toBeGreaterThanOrEqual(frames[i - 1]!.x - 1e-9);
    const last = frames.at(-1)!;
    expect(LAYOUT.halts.map(halt => halt.cels[1])).toContain(last.cel);
    expect(Math.abs(last.x - 56)).toBeLessThanOrEqual((STRIDE / 8) * PER_PX + 1e-6);
    expect(walk.moving).toBe(false);
  });

  it('stands while a new gate starts behind her, until the marker reaches her', () => {
    const walk = new CowWalk(30);
    follow(walk, 3, () => ({ at: 36, speed: 0 }));
    const standing = walk.frame();
    // The next gate starts at 33 and the marker runs from there.
    const frames = follow(walk, 0.15, t => ({ at: 33 + 15 * t, speed: 15 }));
    expect(frames.every(frame => frame.cel === standing.cel && frame.x === standing.x)).toBe(true);
  });
});

describe('the shipped cels', () => {
  let pixels: Uint8Array;
  let width: number;
  beforeAll(async () => {
    const { data, info } = await sharp('public/assets/sprites/vachette_cow_cels.webp').ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    pixels = data;
    width = info.width;
    expect(info.width).toBe(LAYOUT.columns * LAYOUT.cel.w);
    expect(info.height).toBe(LAYOUT.rows * LAYOUT.cel.h);
  });

  /** The columns of a cel where a hoof is on the ground: opaque ink in the rows above its lowest. */
  function contacts(cel: number): boolean[] {
    const left = (cel % LAYOUT.columns) * LAYOUT.cel.w, top = Math.floor(cel / LAYOUT.columns) * LAYOUT.cel.h;
    const alpha = (x: number, y: number) => pixels[((top + y) * width + left + x) * 4 + 3]!;
    let ground = 0;
    for (let y = 0; y < LAYOUT.cel.h; y++) for (let x = 0; x < LAYOUT.cel.w; x++) if (alpha(x, y) > 160) ground = y;
    return Array.from({ length: LAYOUT.cel.w }, (_, x) => {
      for (let y = ground - 5; y <= ground; y++) if (alpha(x, y) > 160) return true;
      return false;
    });
  }

  it('keeps the planted hooves where the registration says, from each walk cel to the next', () => {
    for (let cel = 0; cel < LAYOUT.walk; cel++) {
      const a = contacts(cel), b = contacts((cel + 1) % LAYOUT.walk);
      // Laid over the next cel moved by its step, the planted hooves of one cel land on its own.
      const shifted = (d: number) => a.reduce((n, on, x) => n + (on && b[x - d] ? 1 : 0), 0);
      const step = Math.round(LAYOUT.steps[cel]!);
      const best = Math.max(...[-2, -1, 0, 1, 2].map(e => shifted(step + e)));
      expect(shifted(step)).toBeGreaterThanOrEqual(0.8 * best);
      expect(best).toBeGreaterThan(0.6 * Math.min(a.filter(Boolean).length, b.filter(Boolean).length));
    }
  });
});
