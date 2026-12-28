import sharp from 'sharp';
import { beforeAll, describe, expect, it } from 'vitest';
import cels from '../src/render/neighbour-cels.json';
import moves from '../src/render/neighbour-moves.json';
import gait from '../src/render/mob-gaits.json';
import { GardenEscort } from '../src/core/garden-escort';
import { plantedAt, runSlot, startMotion, stepMotion, stillFrame, STEP, STRIDE_PX, type Drawn, type Want } from '../src/render/neighbour-moves';
import { neighbourWant, turnStage } from '../src/render/garden-feed';

const { cel, anchor, feet } = cels;
let atlas: { data: Uint8Array; width: number };

beforeAll(async () => {
  const { data, info } = await sharp('src/render/neighbour-moves.webp').ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  atlas = { data, width: info.width };
});

/** Whether a cel of the shipped atlas is painted at a pixel of its own. */
function painted(index: number, x: number, y: number) {
  const px = (index % moves.columns) * cel + Math.round(x), py = Math.floor(index / moves.columns) * cel + y;
  return atlas.data[(py * atlas.width + px) * 4 + 3]! > 128;
}

describe('the painted run of the man across the street', () => {
  it('ships every cel it names', () => {
    const used = [...moves.run.cels, ...Object.values(moves.poses), moves.rise, ...moves.stop.sinks, ...moves.spin, ...moves.back.cels];
    const rows = atlas.data.length / 4 / atlas.width / cel;
    for (const index of used) expect(index).toBeLessThan(Math.min(moves.columns * rows, moves.tops.length));
  });

  it('keeps the boot he stands on where the stride put it, cel after cel', () => {
    // Each even cel's legs are sheared so that the planted boot sits at plantedAt(phase) from the anchor:
    // every cel must have boot leather on the ground there.
    for (const [k, index] of moves.run.cels.entries()) {
      const column = anchor + plantedAt(moves.run.phases[k]!);
      const there = [-3, 0, 3].some(dx => [2, 4, 6, 8].some(dy => painted(index, column + dx, feet - dy)));
      expect(there, `run cel ${k} at phase ${moves.run.phases[k]}`).toBe(true);
    }
  });

  it('covers one stride in even cels', () => {
    const { phases } = moves.run;
    for (const [k, phase] of phases.entries()) expect(phase).toBeCloseTo(k / phases.length, 3);
  });

  it('lifts the washing with a raised palm on a cel of its own for every cel of the run', async () => {
    const tall = cel + moves.lift.headroom;
    const { width, height } = await sharp('src/render/neighbour-lift.webp').metadata();
    expect([width, height]).toEqual([moves.columns * cel, Math.ceil(moves.run.cels.length / moves.columns) * tall]);
    expect(moves.lift.palms).toHaveLength(moves.run.cels.length);
    for (const [k, [ahead, above]] of moves.lift.palms!.entries()) {
      // Up over his bonnet, ahead of his face, and inside its cel.
      expect(above, `lift cel ${k}`).toBeGreaterThan(feet - moves.tops[moves.run.cels[k]!]!);
      expect(above).toBeLessThan(feet + moves.lift.headroom);
      expect(ahead).toBeGreaterThan(0);
    }
  });
});

describe('moving him from the player\'s orders', () => {
  const want = (time: number, x: number, moving: Want['moving'], hold: Want['hold'] = 'hub'): Want => ({ time, x, moving, hold, lifting: false });
  const dt = 1 / 30;

  it('shows the move on the very first frame after an order', () => {
    for (const order of ['run', 'bolt', 'back'] as const) {
      const motion = startMotion(300);
      let time = 0;
      for (; time < 1; time += dt) stepMotion(motion, want(time, 300, null));
      const resting = stepMotion(motion, want(time, 300, null)).cel;
      expect(resting).toBe(moves.poses.hub);
      time += dt;
      const first = stepMotion(motion, want(time, 300 + (order === 'run' ? 1.5 : -1.5), order));
      expect(first.cel, order).not.toBe(resting);
    }
  });

  it('gets up from a deep pose without waiting for it to settle', () => {
    const motion = startMotion(300, 'kneel');
    let time = 0;
    for (; time < 1; time += dt) stepMotion(motion, want(time, 300, null, 'kneel'));
    expect(stepMotion(motion, want(time, 300, null, 'kneel')).cel).toBe(moves.poses.kneel);
    time += dt;
    expect(stepMotion(motion, want(time, 301, 'run', 'kneel')).cel).not.toBe(moves.poses.kneel);
  });

  it('keeps the planted boot within a cel\'s travel of where it came down while he runs', () => {
    const motion = startMotion(200);
    let time = 0, x = 200, worst = 0, last: { boot: number; half: boolean } | null = null;
    const half = moves.run.step[0]! / (moves.run.step[0]! + moves.run.step[1]!);
    for (; time < 4; time += dt) {
      x += time > .2 ? 4.2 : 0;
      const frame = stepMotion(motion, want(time, x, time > .2 ? 'run' : null));
      const k = moves.run.cels.indexOf(frame.cel);
      if (k < 0) { last = null; continue; }
      const phase = moves.run.phases[k]!;
      const now = { boot: frame.x + plantedAt(phase) * cels.scale, half: phase < half };
      if (last && last.half === now.half) worst = Math.max(worst, Math.abs(now.boot - last.boot));
      last = now;
    }
    expect(worst).toBeGreaterThan(0);
    expect(worst).toBeLessThanOrEqual(STRIDE_PX / moves.run.cels.length + .5);
  });

  it('keeps reduced motion on still poses', () => {
    expect(stillFrame(want(0, 300, 'run')).cel).toBe(moves.run.cels[0]);
    expect(stillFrame(want(0, 300, null, 'listen')).cel).toBe(moves.poses.listen);
    expect(STEP).toBeGreaterThan(dt);
  });
});

describe('the man the player steers, through a whole escort', () => {
  const dt = 1 / 30;
  type Frame = { point: number; drawn: Drawn; moving: boolean };
  /** Steps an escort through a script of [seconds, action], drawing him as the feed does, and keeps every frame. */
  function play(game: GardenEscort, script: [number, (g: GardenEscort) => void][], seconds: number) {
    const frames: Frame[] = [];
    let motion = null as ReturnType<typeof startMotion> | null;
    const todo = [...script];
    for (let t = 0; t < seconds; t += dt) {
      while (todo.length && todo[0]![0] <= t + 1e-6) todo.shift()![1](game);
      const before = game.position;
      game.step(dt);
      const want = neighbourWant(game);
      motion ??= startMotion(want.x, want.hold);
      frames.push({ point: want.x, drawn: stepMotion(motion, want), moving: game.position !== before });
    }
    return frames;
  }

  // Off on the lamp, stopped, off again, heard (he turns and bolts back to his refuge, and stops there); then, in
  // another garden, one of them walking at him while he stands in the open.
  const runs = () => [
    play(new GardenEscort(true, 42, 0), [[.4, g => g.signal()], [1.9, g => g.signal()], [3, g => g.signal()], [3.7, g => { g.alert = 1.5; }]], 7),
    play(Object.assign(new GardenEscort(true, 42, 0), { position: 2.6, beat: 12.5 }), [], 3.6),
  ];

  it('is drawn on the simulation\'s point on every frame', () => {
    for (const frames of runs()) {
      expect(frames.some(f => f.moving)).toBe(true);
      for (const [k, f] of frames.entries()) expect(Math.abs(f.drawn.x - f.point), `frame ${k}`).toBeLessThanOrEqual(2);
    }
  });

  it('advances evenly: no drawing held and then jumped', () => {
    const frames = runs()[0]!;
    // Per pace (walking, bolting): every frame's advance of the drawn body against the mean advance at that pace.
    const paces = new Map<number, number[]>();
    for (let k = 2; k < frames.length; k++) {
      // Frames where the point kept one pace through the frame before as well.
      const a = frames[k - 2]!, b = frames[k - 1]!, c = frames[k]!;
      if (!b.moving || !c.moving || Math.abs((c.point - b.point) - (b.point - a.point)) > 1e-6) continue;
      const pace = Math.round(Math.abs(c.point - b.point) * 10);
      paces.set(pace, [...paces.get(pace) ?? [], Math.abs(c.drawn.x - b.drawn.x)]);
    }
    expect([...paces.values()].flat().length).toBeGreaterThan(60);
    for (const steps of paces.values()) {
      const mean = steps.reduce((sum, v) => sum + v, 0) / steps.length;
      for (const v of steps) expect(Math.abs(v - mean)).toBeLessThanOrEqual(.15 * mean);
    }
  });

  it('turns round on the spot when heard and runs back on the mirrored stride', () => {
    const frames = runs()[0]!;
    const flipped = frames.filter(f => f.drawn.flip);
    expect(flipped.length).toBeGreaterThan(10);
    expect(frames.some(f => moves.spin.includes(f.drawn.cel))).toBe(true);
    for (const f of flipped) expect(moves.run.cels).toContain(f.drawn.cel);
    expect(runSlot(0)).toBe(0);
  });
});

describe('a prowler turning round at the end of its round', () => {
  it('goes through its two painted turning cels, not a squashed sprite', () => {
    const seen = [];
    for (let rest = .5; rest < .75; rest += .005) seen.push(turnStage(rest, 0));
    const cels = seen.filter(Boolean).map(stage => stage!.cel);
    expect(cels[0]).toBe(0);
    expect(cels.at(-1)).toBe(1);
    expect(seen[0]).toBeNull();
    expect(seen.at(-1)).toBeNull();
    // The turn the other way round is the same painting mirrored.
    expect(turnStage(.6, 1)).toEqual({ cel: 0, flip: true });
    expect(turnStage(.6, 0)).toEqual({ cel: 0, flip: false });
  });

  it('ships the turning cels on the gait atlas cell', async () => {
    const { width, height } = await sharp('src/render/garden-prowler-turn.webp').metadata();
    expect([width, height]).toEqual([2 * gait.cellWidth, gait.cellHeight]);
  });
});
