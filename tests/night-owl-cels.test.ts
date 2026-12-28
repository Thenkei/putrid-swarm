import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import moves from '../src/render/night-owl.json';
import { owlMotion, perchedOwlCel } from '../src/render/night-owl';
import { OWL_LANDS_AT, type NightOwl } from '../src/scenes/night-wildlife';

const { land, takeoff, call } = moves.sequences;
const PERCHED = land.at(-1)!;
const owl = (o: Partial<NightOwl>): NightOwl => ({ age: OWL_LANDS_AT, opacity: 1, calledAt: null, flightAge: null, ...o });

describe('the night owl painted cel by cel', () => {
  it('settles from the touch-down onto the perched picture', () => {
    expect(owlMotion(owl({ age: OWL_LANDS_AT })).phase).toBe('perch');
    expect(perchedOwlCel(owl({ age: OWL_LANDS_AT }))).toBe(land[1]);
    expect(perchedOwlCel(owl({ age: OWL_LANDS_AT + 1 }))).toBe(PERCHED);
  });

  it('calls and comes back to the perched picture', () => {
    expect(perchedOwlCel(owl({ age: 2, calledAt: 2 }))).toBe(call[1]);
    expect(perchedOwlCel(owl({ age: 2.2, calledAt: 2 }))).toBe(call[2]);
    expect(perchedOwlCel(owl({ age: 3, calledAt: 2 }))).toBe(PERCHED);
  });

  it('springs off the post into the first flight cel, the one the wingbeat starts on', () => {
    expect(perchedOwlCel(owl({ age: 4, flightAge: 0 }))).toBe(takeoff[1]);
    // The push off ends on the spring; the flight then opens on the older flight cel the take-off sheet ends with.
    const last = perchedOwlCel(owl({ age: 4, flightAge: .16 }));
    expect(last).toBe(takeoff[4]);
    expect(takeoff.at(-1)).toBe(moves.sequences.beat_a[0]);
  });

  it('keeps every cel shown on the post standing on its talons', async () => {
    const { data, info } = await sharp(`public/assets/sprites/${moves.sprite}.webp`).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const { columns, cellW, cellH, feetY } = moves;
    const lowestTalon = (frame: number) => {
      // The tail hangs below the talons, behind them; read the talons, just in front of the breast line.
      for (let y = cellH - 1; y >= 0; y--) for (let x = moves.breastX - 44; x < moves.breastX - 9; x++) {
        const i = ((Math.floor(frame / columns) * cellH + y) * info.width + frame % columns * cellW + x) * 4;
        if (data[i + 3]! > 128) return y;
      }
      return -1;
    };
    for (const frame of new Set([...land.slice(1), ...takeoff.slice(0, 4), ...call])) {
      // A few pixels of the cel are a fraction of a pixel on screen.
      expect(Math.abs(lowestTalon(frame) - feetY), `cel ${frame}`).toBeLessThanOrEqual(8);
    }
  });
});
