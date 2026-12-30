import { afterEach, describe, expect, it, vi } from 'vitest';
import { project, reframed, unproject, type View } from '../src/render/projection';
import { GLIDE_SECONDS, SideChange, ViewGlide } from '../src/render/view-glide';

const FRAME = 1 / 60;
const yard: View = { rot: 0, zoom: 0.78, cx: 16, cy: 16, x: 0, y: 0, w: 1280, h: 720 };
const house = { gx: 16, gy: 14 };
afterEach(() => vi.unstubAllGlobals());

describe('the yard seen from somewhere else', () => {
  it('leaves from where it was drawn and arrives exactly where it is asked for', () => {
    const door: View = { ...yard, zoom: 1.08, cx: 21.4, cy: 15.6 };
    const glide = new ViewGlide(yard);
    expect(glide.at(door)).toEqual({ ...yard, zoom: expect.closeTo(yard.zoom, 12) });
    let frames = 0;
    while (glide.advance(FRAME)) frames++;
    expect(frames).toBeLessThan(GLIDE_SECONDS.place * 60 + 1);
    expect(glide.at(door)).toBe(door);
  });

  it('starts at once and comes to rest without a jolt', () => {
    const door: View = { ...yard, cx: 21.4, cy: 15.6 };
    const glide = new ViewGlide(yard);
    const steps: number[] = [];
    let last = project(glide.at(door), house.gx, house.gy), going = true;
    while (going) {
      going = glide.advance(FRAME);
      const now = project(glide.at(door), house.gx, house.gy);
      steps.push(Math.hypot(now.x - last.x, now.y - last.y));
      last = now;
    }
    expect(steps[0]).toBe(Math.max(...steps));
    for (let i = 1; i < steps.length; i++) expect(steps[i]).toBeLessThanOrEqual(steps[i - 1]! + 1e-9);
    expect(steps.at(-1)).toBeLessThan(1);
  });

  it('closes in on the point under the pointer without moving it', () => {
    const pointer = { x: 930, y: 210 };
    const under = unproject(yard, pointer.x, pointer.y);
    const zoom = yard.zoom * 1.2;
    const after = unproject({ ...yard, zoom }, pointer.x, pointer.y);
    const nearer: View = { ...yard, zoom, cx: yard.cx + under.gx - after.gx, cy: yard.cy + under.gy - after.gy };
    const glide = new ViewGlide(yard, GLIDE_SECONDS.wheel);
    do {
      const at = project(glide.at(nearer), under.gx, under.gy);
      expect(at.x).toBeCloseTo(pointer.x, 6);
      expect(at.y).toBeCloseTo(pointer.y, 6);
    } while (glide.advance(FRAME));
  });

  it('goes round the house in one turn of the head: one side at a time, both the same way', () => {
    for (const rot of [0, 1] as const) {
      const there: View = { ...yard, rot }, way = rot === 1 ? -1 : 1;
      const change = new SideChange({} as CanvasImageSource, rot);
      /** Where the house of the side that is seen stands, from its place. */
      const passed: number[] = [], sides: boolean[] = [];
      let going = true;
      while (going) {
        const copies = drawnBy(change, there);
        // Until the cut the side that is left covers the whole view, mirrored past its own edge; after it, nothing is left of it.
        expect(copies.length > 0).toBe(change.leaving);
        if (copies.length) {
          expect(Math.min(...copies)).toBeLessThanOrEqual(0);
          expect(Math.max(...copies) + there.w).toBeGreaterThanOrEqual(there.w);
        }
        const nearest = copies.length ? copies.reduce((a, b) => Math.abs(b) < Math.abs(a) ? b : a) : 0;
        passed.push(change.leaving ? nearest : project(change.at(there), house.gx, house.gy).x - project(there, house.gx, house.gy).x);
        sides.push(change.leaving);
        going = change.advance(FRAME);
      }
      const cut = sides.indexOf(false);
      expect(passed[0]).toBeCloseTo(0, 6);
      for (let i = 1; i < passed.length; i++) if (i !== cut) expect(Math.sign(passed[i]! - passed[i - 1]!)).toBe(way);
      // It runs off to one end of the house, and the other side comes from the opposite one.
      expect(Math.sign(passed[cut - 1]!)).toBe(way);
      expect(Math.sign(passed[cut]!)).toBe(-way);
      expect(Math.abs(passed.at(-1)!)).toBeLessThan(4);
      expect(change.at(there)).toBe(there);
      expect(drawnBy(change, there)).toEqual([]);
    }
  });
});

/** Where the copies of the side that is left are laid, from the left edge of the view. */
function drawnBy(change: SideChange, view: View): number[] {
  const drawn: number[] = [], saved: number[] = [];
  let x = 0;
  const ctx = {
    save: () => { saved.push(x); },
    restore: () => { x = saved.pop()!; },
    translate: (by: number) => { x += by; },
    scale: (by: number) => { if (by < 0) x -= view.w; },
    drawImage: () => { drawn.push(x); },
    // Nothing to smear on: that part of the picture is only a blur.
    getTransform: () => ({ a: 1 }),
    canvas: {},
  };
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) });
  change.draw(ctx as unknown as CanvasRenderingContext2D, view);
  return drawn;
}

describe('a shot given more of the stage', () => {
  it('keeps everything it shows where it was, on both sides of the house', () => {
    // The morning report leaves its left side free: the examined spot is centred there, and the yard goes on behind the paper.
    const free = { x: 20, y: 28, w: 766, h: 664 }, stage = { x: 0, y: 0, w: 1280, h: 720 };
    for (const rot of [0, 1] as const) {
      const shot: View = { rot, zoom: 1.2, cx: 12.5, cy: 21, ...free };
      const whole = reframed(shot, stage);
      expect(whole).toMatchObject(stage);
      for (const [gx, gy] of [[12.5, 21], [0, 0], [31, 8]] as const) {
        const before = project(shot, gx, gy), after = project(whole, gx, gy);
        expect(after.x).toBeCloseTo(before.x, 6);
        expect(after.y).toBeCloseTo(before.y, 6);
      }
      expect(project(whole, shot.cx, shot.cy)).toEqual({ x: expect.closeTo(free.x + free.w / 2, 6), y: expect.closeTo(free.y + free.h / 2, 6) });
    }
  });
});
