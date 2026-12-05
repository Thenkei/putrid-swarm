import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import manifest from '../public/assets/manifest.json';
import { DOWN_STROKES, HOLDS, STRUM, strokeAt, strumCel, strumFrame, UP_STROKES, type Stroke } from '../src/render/finale-strum';

describe('the rider playing through the song', () => {
  const FRAMES = STRUM.frames;
  const BEAT_FRAME = 150 / 60 / 60; // beats per frame at sixty frames a second, at the song's tempo
  const step = (from: number, to: number): number => {
    const ahead = (((to - from) % FRAMES) + FRAMES) % FRAMES;
    return Math.min(ahead, FRAMES - ahead);
  };
  /** Plays hits (in beats) frame by frame from `start` to `end`: the cel of every frame, and the stroke cels. */
  const play = (hits: readonly number[], start: number, end: number) => {
    let stroke: Stroke | null = null;
    const pending = [...hits];
    const frames: { beats: number; frame: number; hit: boolean }[] = [];
    for (let beats = start; beats < end; beats += BEAT_FRAME) {
      let hit = false;
      while (pending.length && pending[0]! <= beats) {
        stroke = strokeAt(stroke, beats);
        pending.shift();
        hit = true;
      }
      frames.push({ beats, frame: strumFrame(stroke, beats), hit });
    }
    return frames;
  };

  it('waits with the hand off the strings until the player plays', () => {
    for (const beats of [-2, 0, 3.5, 40]) expect(HOLDS).toContain(strumFrame(null, beats));
  });

  it('crosses the strings on the very frame of a hit, down on a beat and up between, early or late', () => {
    for (const hit of [4, 4.08, 3.93, 4.5, 4.58, 5.43, 6, 7.5]) {
      for (const before of [null, ...[0, 0.5, 1, 1.5, 2, 2.5, 3.25].map((at) => strokeAt(null, hit - at))]) {
        const stroke = strokeAt(before, hit);
        const frame = strumFrame(stroke, hit);
        const onBeat = Math.abs(hit - Math.round(hit)) < 0.25;
        expect(onBeat ? DOWN_STROKES : UP_STROKES).toContain(frame);
        // From wherever he was, the next painted key, never across the cycle.
        expect(step(strumFrame(before, hit), frame)).toBeLessThanOrEqual(FRAMES / STRUM.keys);
      }
    }
  });

  it('stops stroking within a beat of the last hit and holds, hand off the strings, then picks up again', () => {
    const frames = play([8, 8.5, 9, 13], 7, 15);
    for (const { beats, frame } of frames) {
      // Three quarters of a beat after the last hit (at 9), and until the next one: holding, the hand off the strings.
      if (beats >= 9.75 && beats < 13) expect(HOLDS).toContain(frame);
    }
    const next = frames.find((f) => f.hit && f.beats >= 13)!;
    expect(DOWN_STROKES).toContain(next.frame);
    // Into the hold one cel at a time; out of it on the hit, to the painted key beside it.
    for (let i = 1; i < frames.length; i++) {
      expect(step(frames[i - 1]!.frame, frames[i]!.frame)).toBeLessThanOrEqual(frames[i]!.hit ? FRAMES / STRUM.keys : 1);
    }
  });

  it('plays the painted cycle when every quaver is hit on time, skipping only the cel after a hold', () => {
    const quavers = Array.from({ length: 32 }, (_, i) => 10 + i / 2);
    const frames = play(quavers, 10, 26);
    const afterHold = HOLDS.map((hold) => (hold + 1) % FRAMES);
    for (let i = 1; i < frames.length; i++) {
      const [from, to] = [frames[i - 1]!.frame, frames[i]!.frame];
      expect(step(from, to)).toBeLessThanOrEqual((HOLDS as readonly number[]).includes(from) && frames[i]!.hit ? 2 : 1);
      expect(afterHold).not.toContain(to);
    }
    expect(new Set(frames.map((f) => f.frame)).size).toBe(FRAMES - HOLDS.length);
  });

  it('has its cels in the shipped atlas, a row pair per rider', () => {
    const atlas = manifest.finale_strum_atlas;
    expect(atlas.w).toBe(STRUM.width);
    for (const oneArm of [false, true]) {
      for (let frame = 0; frame < STRUM.frames; frame++) {
        const at = strumCel(frame, oneArm);
        expect(at.x + STRUM.cel.w).toBeLessThanOrEqual(atlas.w);
        expect(at.y + STRUM.cel.h).toBeLessThanOrEqual(atlas.h);
      }
    }
    expect(strumCel(0, true).y).toBe(strumCel(0, false).y + 2 * STRUM.cel.h);
  });

  it('moves from cel to cel above the knees, on boots that stay planted', async () => {
    const { data, info } = await sharp('public/assets/sprites/finale_strum_atlas.webp').ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const { w, h } = STRUM.cel;
    const cel = (frame: number, oneArm: boolean): Uint8Array => {
      const at = strumCel(frame, oneArm);
      const out = new Uint8Array(w * h * 4);
      for (let y = 0; y < h; y++) out.set(data.subarray(((at.y + y) * info.width + at.x) * 4, ((at.y + y) * info.width + at.x + w) * 4), y * w * 4);
      return out;
    };
    // Mean difference per pixel of two cels over a band of rows, colour weighted by its alpha (what is drawn), 0–255.
    const differ = (a: Uint8Array, b: Uint8Array, from: number, to: number): number => {
      let sum = 0;
      for (let p = from * w; p < to * w; p++) {
        const [ka, kb] = [a[p * 4 + 3]! / 255, b[p * 4 + 3]! / 255];
        for (let c = 0; c < 3; c++) sum += Math.abs(a[p * 4 + c]! * ka - b[p * 4 + c]! * kb);
        sum += Math.abs(a[p * 4 + 3]! - b[p * 4 + 3]!);
      }
      return sum / ((to - from) * w * 4);
    };
    const inkBottom = (pixels: Uint8Array): number => {
      for (let y = h - 1; y >= 0; y--) for (let x = 0; x < w; x++) if (pixels[(y * w + x) * 4 + 3]! > 127) return y;
      return -1;
    };
    for (const oneArm of [false, true]) {
      const cels = Array.from({ length: STRUM.frames }, (_, frame) => cel(frame, oneArm));
      const soles = inkBottom(cels[0]!);
      for (let frame = 0; frame < STRUM.frames; frame++) {
        const next = cels[(frame + 1) % STRUM.frames]!;
        // The head, the shoulders and the strumming arm: never the same picture twice in a row.
        expect(differ(cels[frame]!, next, 0, Math.round(h * 0.55))).toBeGreaterThan(2);
        // The boots on the footplate do not move.
        expect(Math.abs(inkBottom(cels[frame]!) - soles)).toBeLessThanOrEqual(1);
        expect(differ(cels[frame]!, next, soles - 20, soles + 1)).toBeLessThan(4);
      }
    }
  });
});
