import { describe, expect, it } from 'vitest';
import { BAKER, Beast, LOOPS, SEATED, TWEENS, cycleIndex, frameAt, headUp, homeward, pathBetween, rising, sequence, sipping, type BakerFrame, type Pose } from '../src/render/shed-baker';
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

  it('gets back to the painting a loop starts from by the shorter way round, frame by frame, and stops there even in long steps', () => {
    for (const { sequence: name, frameSeconds } of Object.values(LOOPS)) {
      const loop = sequence(name)!, frames = loop.frames.length, shows = (at: number): number => cycleIndex(loop, at, frameSeconds);
      for (const by of [.05, .3]) for (let from = 0; from < 3 * frames * frameSeconds; from += .07) {
        let at = from, way = 0;
        for (; shows(at) !== 0 && way < 9; way += by) {
          const before = shows(at);
          at = homeward(loop, at, frameSeconds, by);
          const moved = Math.abs(shows(at) - before);
          if (by < frameSeconds) expect(Math.min(moved, frames - moved), `${name}, ${from} s`).toBeLessThanOrEqual(1);
        }
        expect(way, `${name}, ${from} s`).toBeLessThan((frames / 2) * frameSeconds + by);
      }
    }
  });

  it('pushes himself up off the floor without ever sinking back, and ends as he was painted', () => {
    const { frames, dropped } = sequence('rise')!, heights: number[] = [];
    for (let share = 0; share <= 1; share += .005) {
      const { index, bent } = rising(frames, share);
      if (index >= dropped!) heights.push(-BAKER.cels[frames[index]!.cel!]![5] * (1 - bent));
    }
    heights.slice(1).forEach((tall, i) => expect(tall, `${i}`).toBeGreaterThanOrEqual(heights[i]! - 1e-6));
    // He is on his way up most of the time, not held in one pose after another.
    expect(heights.filter((tall, i) => tall > (heights[i - 1] ?? 0)).length).toBeGreaterThan(heights.length * .4);
    expect(rising(frames, 1)).toEqual({ index: frames.length - 1, bent: 0 });
  });

  it('stands him up taller than he sits, as the standing painting is drawn', () => {
    const tallest = (name: string): number => Math.max(...sequence(name)!.frames.filter((f) => f.cel !== undefined).map((f) => -BAKER.cels[f.cel!]![5]));
    expect(tallest('rise')).toBeGreaterThan(400 * (BAKER.standing - 0.12));
    expect(tallest('walk')).toBeGreaterThan(400 * (BAKER.standing - 0.12));
  });
});

describe('the baker, given the bowl', () => {
  it('sips on the cels where his face is over it, and not while his head is thrown back', () => {
    const { sequence: name, frameSeconds } = LOOPS.drink!, loop = sequence(name)!, over = [40, 41, 42, 43];
    const shown = (t: number): number | undefined => loop.frames[cycleIndex(loop, t, frameSeconds)]!.cel;
    for (let t = 0; t < 4; t += 1 / 60) {
      const sips = sipping(t);
      expect(sips, `${t}`).toBe(Math.min(1, Math.max(0, sips)));
      expect(Math.abs(sips - sipping(t + 1 / 60)), `${t}`).toBeLessThan(.2);
      if (sips > .1) expect(over, `${t}`).toContain(shown(t));
    }
    for (const i of [1, 2, 3]) expect(sipping((i + .9) * frameSeconds)).toBeGreaterThan(.9);
  });
});

describe('the beast on his chain', () => {
  /** A snarl that swells and dies away. */
  const SNARL = [.1, .3, .6, 1, 1, 1, .8, .5, .2, 0, 0, 0];
  const LUNGE = sequence('lunge')!.frames.map(({ cel }) => cel).filter(cel => cel !== undefined);

  type Seen = Pick<Beast, 'frame' | 'jaw' | 'lean' | 'knock' | 'chain'>;
  const seen = ({ frame, jaw, lean, knock, chain }: Beast): Seen => ({ frame, jaw, lean, knock, chain });
  function play(beast: Beast, seconds: number, free = true): Seen[] {
    return Array.from({ length: Math.round(seconds * 60) }, () => {
      beast.step(1 / 60, free);
      return seen(beast);
    });
  }
  /** What moves of him, as numbers that are 0 when he only crouches there. */
  const moved = ({ jaw, lean, knock, chain }: Seen): number[] => [jaw, lean, knock, chain.taut, chain.shiver];
  const still = (one: Seen): void => {
    expect(one.frame).toBeNull();
    for (const much of moved(one)) expect(Math.abs(much)).toBeLessThan(.02);
  };

  it('only crouches there until his chain is heard', () => {
    play(new Beast(SNARL), 3).forEach(still);
  });

  it('pulls with what the lunge does not show, and is in his crouch again before the soonest rattle that can follow', () => {
    const beast = new Beast(SNARL), shown = new Set<number>();
    for (let pull = 0; pull < 12; pull++) {
      beast.pulls();
      const pulled = play(beast, 1.8);
      for (const one of pulled) {
        if (one.frame) shown.add(one.frame.cel!);
        for (const much of moved(one)) expect(Math.abs(much)).toBeLessThanOrEqual(1.3);
      }
      expect(pulled[10]!.frame).toBeNull();
      expect(pulled.at(-1)!.frame).toBeNull();
      expect(Math.abs(pulled.at(-1)!.lean) + pulled.at(-1)!.chain.taut).toBeLessThan(.01);
    }
    expect(shown.size).toBeGreaterThan(1);
    expect([...shown].filter(cel => LUNGE.includes(cel))).toEqual([]);
  });

  it('puts his hand to the floor one time in three, and not every third time', () => {
    const beast = new Beast(SNARL);
    const hard = Array.from({ length: 30 }, () => {
      beast.pulls();
      return new Set(play(beast, 1.8).map(({ frame }) => frame)).size > 2;
    });
    expect(hard[0]).toBe(true);
    for (let three = 0; three < 30; three += 3) expect(hard.slice(three, three + 3).filter(Boolean)).toHaveLength(1);
    expect(new Set(hard.flatMap((is, i) => (is ? [i % 3] : []))).size).toBe(3);
  });

  it('lets go of it without a jerk, whenever he is disturbed', () => {
    for (let at = .05; at < 1.4; at += .05) {
      const beast = new Beast(SNARL);
      beast.pulls();
      beast.snarls();
      let [was] = play(beast, at).slice(-1);
      const after = play(beast, .4, false);
      for (const now of after) {
        for (const [i, much] of moved(now).slice(0, 2).entries()) expect(Math.abs(much - moved(was!)[i]!), `${at}`).toBeLessThan(.45);
        was = now;
      }
      expect(after[11]!.frame, `${at}`).toBeNull();
      expect(after.at(-1)!.lean).toBeCloseTo(0);
      expect(after.at(-1)!.jaw).toBeLessThan(.01);
      expect(after.at(-1)!.chain.taut).toBeCloseTo(0);
    }
  });

  it('opens his jaw as loud as he is heard, and never while he may not', () => {
    const beast = new Beast(SNARL);
    beast.snarls();
    const jaws = play(beast, .6).map(({ jaw }) => jaw);
    expect(Math.max(...jaws)).toBeGreaterThan(.85);
    expect(jaws.indexOf(Math.max(...jaws)) / 60).toBeCloseTo(.24, 1);
    expect(jaws.at(-1)).toBeLessThan(.05);
    beast.snarls();
    for (const { jaw } of play(beast, .6, false)) expect(jaw).toBeLessThan(.05);
  });

  it('raises his head at the door without a stop, from the one picture to the next', () => {
    const tall = (since: number): number => {
      const { frame, tall: stretched } = headUp(since);
      expect(Math.abs(stretched - 1), `${since}`).toBeLessThan(.06);
      return stretched * (frame ? -BAKER.cels[frame.cel!]![5] : SEATED);
    };
    expect(headUp(-1)).toEqual({ frame: { ...sequence('lunge')!.frames[2] }, tall: 1 });
    expect(headUp(5)).toEqual({ frame: null, tall: 1 });
    for (let at = 0; at < 1; at += 1 / 60) {
      const rises = tall(at) - tall(at - 1 / 60);
      expect(rises).toBeGreaterThanOrEqual(0);
      expect(rises).toBeLessThan(5);
    }
  });
});
