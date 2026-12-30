import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PhotoCamera, sizeCanvas } from '../src/render/photo-camera';
import type { View } from '../src/render/projection';

const motion = vi.hoisted(() => ({ calm: false }));
vi.mock('../src/engine/motion', () => ({ calmMotion: () => motion.calm }));

const gate: View = { rot: 0, zoom: 3, cx: 10, cy: 16, x: 0, y: 0, w: 1400, h: 1000 };
const barn: View = { ...gate, cx: 17, cy: 11 };

/** A canvas that remembers what was laid on it, and a clock that is moved by hand. */
function stage() {
  const drawn: unknown[] = [];
  const context = new Proxy({} as Record<string, unknown>, {
    get: (own, name) => own[name as string] ?? (name === 'getTransform' ? () => ({ a: 1 }) : (...args: unknown[]) => { if (name === 'drawImage') drawn.push(args[0]); }),
    set: (own, name, value) => { own[name as string] = value; return true; },
  });
  const canvas = () => {
    const node = { width: gate.w, height: gate.h, getContext: () => context };
    Object.assign(context, { canvas: node });
    return node as unknown as HTMLCanvasElement;
  };
  let waiting: FrameRequestCallback | null = null, now = 0;
  vi.stubGlobal('document', { createElement: canvas });
  vi.stubGlobal('performance', { now: () => now });
  vi.stubGlobal('requestAnimationFrame', (call: FrameRequestCallback) => { waiting = call; return 1; });
  vi.stubGlobal('cancelAnimationFrame', () => { waiting = null; });
  return {
    canvas: canvas(), drawn,
    /** Lets one picture pass; false when nothing asked for it. */
    pass: (ms = 1000 / 60) => {
      const call = waiting;
      if (!call) return false;
      waiting = null;
      call(now += ms);
      return true;
    },
  };
}

/** A camera on `gate`, and all the places its photographs were painted from. */
function filming() {
  const { canvas, drawn, pass } = stage(), from: View[] = [];
  let aim = gate;
  const camera = new PhotoCamera(canvas, seen => { from.push(seen(aim)); });
  camera.show();
  return { camera, from, drawn, pass, show: (to: View) => { aim = to; camera.show(); } };
}

describe('photo camera', () => {
  beforeEach(() => { motion.calm = false; });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('stands still on its first photograph', () => {
    const { from, pass } = filming();
    expect(from).toEqual([gate]);
    expect(pass()).toBe(false);
  });

  it('travels to the next subject without a jump, and stops there', () => {
    const { from, pass, show } = filming();
    show(barn);
    // The picture painted by the press itself is the one that was there.
    expect(from.at(-1)!.cx).toBeCloseTo(gate.cx);
    while (pass());
    const steps = from.slice(1).map((view, i) => view.cx - from[i]!.cx);
    expect(from.at(-1)).toEqual(barn);
    expect(from.length).toBeGreaterThan(15);
    expect(Math.min(...steps)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...steps)).toBeLessThan((barn.cx - gate.cx) / 5);
  });

  it('keeps going when only the content changes on the way', () => {
    const { from, pass, show } = filming();
    show(barn);
    for (let i = 0; i < 5; i++) pass();
    const reached = from.at(-1)!.cx;
    show({ ...barn });
    expect(from.at(-1)!.cx).toBeCloseTo(reached);
    pass();
    expect(from.at(-1)!.cx).toBeGreaterThan(reached);
  });

  it('sets off again from where it is when another subject is named on the way', () => {
    const { from, pass, show } = filming();
    show(barn);
    for (let i = 0; i < 5; i++) pass();
    const reached = from.at(-1)!;
    show(gate);
    expect(from.at(-1)!.cx).toBeCloseTo(reached.cx);
    while (pass());
    expect(from.at(-1)).toEqual(gate);
  });

  it('turns to the other side of the house with the side that is left still in view', () => {
    const { from, drawn, pass, show } = filming();
    const back: View = { ...gate, rot: 1, cx: 8, cy: 6 };
    show(back);
    expect(drawn.length).toBeGreaterThan(0);
    while (pass());
    expect(from.at(-1)).toEqual(back);
  });

  it('cuts to a window of another size, and for whoever asked for less movement', () => {
    const { from, pass, show } = filming();
    const narrow = { ...barn, w: 700 };
    show(narrow);
    expect(from.at(-1)).toEqual(narrow);
    expect(pass()).toBe(false);
    motion.calm = true;
    show({ ...gate, w: 700 });
    expect(from.at(-1)).toEqual({ ...gate, w: 700 });
    expect(pass()).toBe(false);
  });

  it('stops with its window', () => {
    const { camera, from, pass, show } = filming();
    show(barn);
    camera.stop();
    const painted = from.length;
    pass();
    expect(from).toHaveLength(painted);
  });

  it('leaves the picture of a canvas that already has its size', () => {
    const set: string[] = [];
    const canvas = { get width() { return 700; }, set width(_) { set.push('width'); }, get height() { return 500; }, set height(_) { set.push('height'); } };
    sizeCanvas(canvas as HTMLCanvasElement, 700.2, 499.8);
    expect(set).toEqual([]);
    sizeCanvas(canvas as HTMLCanvasElement, 701, 500);
    expect(set).toEqual(['width']);
  });
});
