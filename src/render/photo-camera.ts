// The camera of a photograph of the yard, beside the sheet of a defence and the list of the damage. Each time another
// thing was named, another picture stood there in the next frame, and nothing said that it was the same yard, a few steps
// away. The camera now goes from one to the other, as the one over the yard does (render/view-glide.ts).

import { calmMotion } from '../engine/motion';
import type { View } from './projection';
import { GLIDE_SECONDS, SideChange, ViewGlide } from './view-glide';

/** Where to paint a photograph from, given the place it is to be taken from. */
export type Seen = (aim: View) => View;

/** A picture that did not come in time does not make the camera jump (seconds). */
const LONGEST_STEP = 0.05;

const samePlace = (a: View, b: View): boolean => a.rot === b.rot && a.zoom === b.zoom && a.cx === b.cx && a.cy === b.cy;
/** One step of the thing that is being moved: the camera only leans after it. */
const nextDoor = (a: View, b: View): boolean => a.zoom === b.zoom && Math.abs(a.cx - b.cx) + Math.abs(a.cy - b.cy) < 1.5;

export class PhotoCamera {
  private aim: View | undefined;
  private drawnFrom: View | undefined;
  private glide: ViewGlide | null = null;
  private sideChange: SideChange | null = null;
  private request = 0;
  private drawnAt = 0;

  /** `take` paints the whole photograph on `canvas`, and leaves what the canvas holds alone until it has asked where from. */
  constructor(private readonly canvas: HTMLCanvasElement, private readonly take: (seen: Seen) => void) {}

  /** To call when anything in the photograph has changed, the place it is taken from included. */
  show(): void {
    this.draw(aim => {
      this.follow(aim);
      return this.seenFrom(aim);
    });
    if (this.moving && !this.request) {
      this.drawnAt = performance.now();
      this.request = requestAnimationFrame(this.step);
    }
  }

  /** The photograph is put away. */
  stop(): void {
    cancelAnimationFrame(this.request);
    this.request = 0;
    this.glide = this.sideChange = null;
  }

  private get moving(): boolean {
    return !!(this.glide || this.sideChange);
  }

  private readonly step = (now: number): void => {
    const dt = Math.min(LONGEST_STEP, Math.max(0, now - this.drawnAt) / 1000);
    this.drawnAt = now;
    if (this.glide && !this.glide.advance(dt)) this.glide = null;
    if (this.sideChange && !this.sideChange.advance(dt)) this.sideChange = null;
    this.draw(aim => this.seenFrom(aim));
    this.request = this.moving ? requestAnimationFrame(this.step) : 0;
  };

  /** Sets off for `aim`, unless the camera is there or on its way already. */
  private follow(aim: View): void {
    const { aim: last, drawnFrom: from } = this;
    this.aim = aim;
    if (last && from && samePlace(last, aim) && last.w === aim.w && last.h === aim.h) return;
    this.glide = this.sideChange = null;
    // The first photograph, or the same one in a window of another size.
    if (!from || from.w !== aim.w || from.h !== aim.h || calmMotion()) return;
    if (from.rot === aim.rot) {
      this.glide = new ViewGlide(from, nextDoor(from, aim) ? GLIDE_SECONDS.wheel : GLIDE_SECONDS.place);
      return;
    }
    const before = document.createElement('canvas');
    before.width = this.canvas.width;
    before.height = this.canvas.height;
    before.getContext('2d')?.drawImage(this.canvas, 0, 0);
    this.sideChange = new SideChange(before, aim.rot);
  }

  private seenFrom(aim: View): View {
    const seen = this.sideChange?.at(aim) ?? this.glide?.at(aim) ?? aim;
    this.drawnFrom = seen;
    return seen;
  }

  private draw(seen: Seen): void {
    this.take(seen);
    const ctx = this.sideChange && this.canvas.getContext('2d');
    if (ctx) this.sideChange!.draw(ctx, { x: 0, y: 0, w: this.canvas.width, h: this.canvas.height });
  }
}

/** Gives a canvas the size it is painted at. One that has it keeps its picture: setting it again would wipe it. */
export function sizeCanvas(canvas: HTMLCanvasElement, width: number, height: number): void {
  const w = Math.round(width), h = Math.round(height);
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
}
