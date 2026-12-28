import { describe, expect, it } from 'vitest';
import { BAKER, LOOPS, TWEENS, cycleIndex, frameAt, pathBetween, sequence, type BakerFrame, type Pose } from '../src/render/shed-baker';
import SPRITES from '../public/assets/manifest.json';

const manifest = SPRITES as unknown as Record<string, { w: number; h: number }>;
const POSES: readonly Pose[] = ['feral', 'drift', 'lucid', 'drink', 'knead', 'slump'];
const first = (name: string): BakerFrame => sequence(name)!.frames[0]!;
const last = (name: string): BakerFrame => sequence(name)!.frames.at(-1)!;

describe('the baker of the shed, painted moving', () => {
  it('lays every cel inside its atlas', () => {
    const atlas = manifest[BAKER.sprite];
    expect(atlas).toBeDefined();
    for (const [x, y, w, h, , , p] of BAKER.cels) {
      expect(x + w).toBeLessThanOrEqual(atlas!.w);
      expect(y + h).toBeLessThanOrEqual(atlas!.h);
      expect(p).toBeGreaterThan(0);
    }
    for (const seq of Object.values(BAKER.sequences)) {
      for (const frame of seq.frames) {
        expect(frame.pose !== undefined || (frame.cel !== undefined && BAKER.cels[frame.cel] !== undefined)).toBe(true);
      }
    }
  });

  it('starts and ends every change of pose on the older paintings it joins, so nothing pops in or out', () => {
    for (const [from, to, name] of TWEENS) {
      expect(first(name).pose, name).toBe(from);
      expect(last(name).pose, name).toBe(to);
    }
    expect(first('lunge').pose).toBe('feral');
    expect(last('lunge').pose).toBe('lunge');
    expect(first('surge').pose).toBe('lucid');
    expect(last('surge').pose).toBe('lunge');
    expect(first('recoil').pose).toBe('lunge');
    expect(last('recoil').pose).toBe('feral');
    expect(first('rise').pose).toBe('lucid');
  });

  it('paints a way between every two poses the scene moves him between', () => {
    // Zones up and down, a bowl given and taken back, the flour's kneading, the slump of a man worn out, a surge.
    const played: readonly (readonly [Pose, Pose])[] = [
      ['feral', 'drift'], ['drift', 'lucid'], ['lucid', 'drift'], ['drift', 'feral'], ['lucid', 'feral'],
      ['lucid', 'drink'], ['drift', 'drink'], ['drink', 'lucid'], ['drink', 'drift'], ['slump', 'drink'], ['drink', 'slump'],
      ['knead', 'lucid'], ['knead', 'drift'], ['lucid', 'slump'], ['slump', 'lucid'],
    ];
    for (const [from, to] of played) {
      const path = pathBetween(from, to);
      expect(path, `${from} → ${to}`).not.toBeNull();
      expect(path![0]!.from).toBe(from);
      expect(path!.at(-1)!.to).toBe(to);
      for (const step of path!) {
        const frames = sequence(step.sequence)!.frames;
        expect(frameAt(frames, 0, step.reverse).pose).toBe(step.from);
        expect(frameAt(frames, 1, step.reverse).pose).toBe(step.to);
      }
    }
    expect(pathBetween('feral', 'feral')).toEqual([]);
  });

  it('goes round its loops from the older painting of the pose', () => {
    for (const pose of POSES) {
      const loop = LOOPS[pose];
      if (!loop) continue;
      const seq = sequence(loop.sequence)!;
      expect(seq.frames[seq.cycle ?? 0]!.pose).toBe(pose);
      expect(cycleIndex(seq, 0, loop.frameSeconds)).toBe(seq.cycle ?? 0);
      expect(cycleIndex(seq, loop.frameSeconds * (seq.frames.length - (seq.cycle ?? 0)), loop.frameSeconds)).toBe(seq.cycle ?? 0);
    }
  });

  it('walks off from the very picture the getting-up ends on, and leaves the shackle on the floor', () => {
    const rise = sequence('rise')!;
    const walk = sequence('walk')!;
    const end = BAKER.cels[last('rise').cel!]!;
    const start = BAKER.cels[first('walk').cel!]!;
    // Same figure, same size, same place under him (within a pixel): only where it sits in the atlas may differ.
    expect(start.slice(2, 4)).toEqual(end.slice(2, 4));
    expect(Math.abs(start[4] - end[4])).toBeLessThan(1);
    expect(Math.abs(start[5] - end[5])).toBeLessThan(1);
    expect(walk.chain).toBe(false);
    expect(walk.cycle).toBeGreaterThan(0);
    expect(rise.dropped).toBeGreaterThan(0);
    const rest = rise.frames[rise.dropped!]!.shackle;
    for (const frame of rise.frames.slice(rise.dropped)) expect(frame.shackle).toEqual(rest);
    expect(BAKER.props.shackle).toBeDefined();
  });

  it('stands him up taller than he sits, as the standing painting is drawn', () => {
    const tallest = (name: string): number => Math.max(...sequence(name)!.frames.filter((f) => f.cel !== undefined).map((f) => -BAKER.cels[f.cel!]![5]));
    expect(tallest('rise')).toBeGreaterThan(400 * (BAKER.standing - 0.12));
    expect(tallest('walk')).toBeGreaterThan(400 * (BAKER.standing - 0.12));
  });
});
