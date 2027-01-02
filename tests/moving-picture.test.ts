import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { animate } from '../src/engine/moving-picture';

const env = vi.hoisted(() => ({ calm: false }));
vi.mock('../src/engine/motion', () => ({ calmMotion: () => env.calm }));

/** A picture in a page, and the frames of the browser it is drawn by. */
function page() {
  const node = { isConnected: true, inert: false, closest: () => (node.inert ? {} : null) };
  const waiting = new Map<number, FrameRequestCallback>();
  let next = 1, now = 1000;
  vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => { waiting.set(next, run); return next++; });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => { waiting.delete(id); });
  const drawn: [number, number][] = [];
  const pass = (seconds: number, fps = 60): void => {
    for (let i = 0; i < Math.round(seconds * fps); i++) {
      now += 1000 / fps;
      const due = [...waiting.values()];
      waiting.clear();
      for (const run of due) run(now);
    }
  };
  return { node, drawn, pass, waiting, start: () => animate(node as unknown as Element, (seconds, dt) => { drawn.push([seconds, dt]); }) };
}

beforeEach(() => { env.calm = false; });
afterEach(() => { vi.unstubAllGlobals(); });

describe('a picture that moves in a page', () => {
  it('is there at once, then runs on its own clock', () => {
    const { drawn, pass, start } = page();
    start();
    expect(drawn).toEqual([[0, 0]]);
    pass(2);
    expect(drawn.at(-1)![0]).toBeCloseTo(2, 1);
    for (let i = 1; i < drawn.length; i++) expect(drawn[i]![0]).toBeGreaterThanOrEqual(drawn[i - 1]![0]);
  });

  it('goes on from where it was after a long wait', () => {
    const { drawn, pass, start } = page();
    start();
    pass(1);
    const before = drawn.at(-1)![0];
    pass(30, 1 / 30);
    expect(drawn.at(-1)![0] - before).toBeLessThanOrEqual(.1 + 1e-9);
  });

  it('stands still under a card, and goes on once it is gone', () => {
    const { node, drawn, pass, start } = page();
    start();
    pass(1);
    node.inert = true;
    const held = drawn.length;
    pass(5);
    expect(drawn).toHaveLength(held);
    node.inert = false;
    pass(.5);
    expect(drawn.at(-1)![0]).toBeCloseTo(1.5, 1);
  });

  it('is let go of with its page', () => {
    const { node, drawn, pass, waiting, start } = page();
    start();
    pass(1);
    node.isConnected = false;
    const held = drawn.length;
    pass(1);
    expect(drawn).toHaveLength(held);
    expect(waiting.size).toBe(0);
  });

  it('waits to be put in the page, and not for ever', () => {
    const { node, drawn, pass, waiting, start } = page();
    node.isConnected = false;
    start();
    pass(1);
    expect(drawn).toHaveLength(1);
    node.isConnected = true;
    pass(1);
    expect(drawn.length).toBeGreaterThan(50);
    const never = page();
    never.node.isConnected = false;
    never.start();
    never.pass(20);
    expect(never.waiting.size).toBe(0);
    expect(waiting.size).toBeLessThanOrEqual(1);
  });

  it('is stopped by whoever started it', () => {
    const { drawn, pass, waiting, start } = page();
    const stop = start();
    pass(1);
    stop();
    const held = drawn.length;
    pass(1);
    expect(drawn).toHaveLength(held);
    expect(waiting.size).toBe(0);
  });

  it('is one picture for somebody who asked for less motion, from the start or on the way', () => {
    env.calm = true;
    const still = page();
    still.start();
    still.pass(3);
    expect(still.drawn).toEqual([[0, 0]]);
    env.calm = false;
    const moving = page();
    moving.start();
    moving.pass(1);
    env.calm = true;
    moving.pass(1);
    expect(moving.drawn.at(-1)).toEqual([0, 0]);
    expect(moving.waiting.size).toBe(0);
  });
});
