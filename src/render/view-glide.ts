// The yard, seen from somewhere else. A press on a door, on the other side of the house or on the way back to the middle
// changed the whole picture from one frame to the next, and so did a notch of the wheel: the eye had to find the house
// again every time. The picture now travels there. Only the picture does: the pointer and the rules answer from the first
// instant for where it is going, and a hand that drags the yard meanwhile is followed.

import { unproject, type Rot, type View } from './projection';
import { drawSmear, streakOf, tiles, whipIn, whipOut } from './whip';

/** How long the picture is on its way (seconds): along one side of the house, round to the other, for a notch of the wheel. */
export const GLIDE_SECONDS = { place: 0.3, round: 0.34, wheel: 0.14 } as const;
/** How far aside one side of the house goes, and the other comes from (stage pixels). */
const REACH = 280;

/** Quick to answer, gentle to arrive: more than half of the way is done in a quarter of the time. */
const eased = (t: number): number => 1 - (1 - t) ** 3;
const between = (a: number, b: number, t: number): number => a + (b - a) * t;

abstract class Movement {
  private age = 0;

  constructor(private readonly seconds: number) {}

  /** Moves the picture on; false once it has arrived. */
  advance(dt: number): boolean {
    this.age += dt;
    return this.age < this.seconds;
  }

  protected get progress(): number {
    return Math.min(1, this.age / this.seconds);
  }
}

/** Along one side of the house, nearer or farther. */
export class ViewGlide extends Movement {
  constructor(private readonly from: View, seconds: number = GLIDE_SECONDS.place) {
    super(seconds);
  }

  /** The view to draw on the way to `to`, which may itself be moving under a hand. */
  at(to: View): View {
    const way = eased(this.progress);
    if (way >= 1 || this.from.rot !== to.rot) return to;
    return {
      ...to,
      // Taken this way rather than straight, the point the wheel closes in on does not stir under the pointer.
      zoom: 1 / between(1 / this.from.zoom, 1 / to.zoom, way),
      cx: between(this.from.cx, to.cx, way),
      cy: between(this.from.cy, to.cy, way),
    };
  }
}

/**
 * Round to the other side of the house, in one turn of the head (render/whip.ts): the side that is left runs off, and the
 * other comes to rest from the end it went to. The two roofs are never seen one through the other.
 */
export class SideChange extends Movement {
  private readonly way: 1 | -1;

  /** `before` is the last picture of the side that is left, as large as the view. */
  constructor(private readonly before: CanvasImageSource, to: Rot) {
    super(GLIDE_SECONDS.round);
    // Round by one end of the house, and back by the same.
    this.way = to === 1 ? 1 : -1;
  }

  /** Whether the side that is left is still the one that is seen. */
  get leaving(): boolean {
    return this.progress < .5;
  }

  /** How far from its place the side that is seen stands. */
  private get aside(): number {
    const done = this.progress * 2;
    return this.way * (this.leaving ? whipOut(done, REACH) : whipIn(done - 1, REACH));
  }

  /** The side that comes, on its way to `to`. */
  at(to: View): View {
    const aside = this.leaving ? 0 : this.aside;
    if (aside === 0) return to;
    const middle = unproject(to, to.x + to.w / 2 - aside, to.y + to.h / 2);
    return { ...to, cx: middle.gx, cy: middle.gy };
  }

  /** Over the side that comes, once it is painted. Mirrored past its own edge, the one that is left never shows where it ends. */
  draw(ctx: CanvasRenderingContext2D, area: Pick<View, 'x' | 'y' | 'w' | 'h'>): void {
    if (this.leaving) {
      for (const { x, mirrored } of tiles(this.aside, area.w)) {
        ctx.save();
        ctx.translate(area.x + x + (mirrored ? area.w : 0), area.y);
        if (mirrored) ctx.scale(-1, 1);
        ctx.drawImage(this.before, 0, 0, area.w, area.h);
        ctx.restore();
      }
    }
    drawSmear(ctx, area, streakOf(this.aside, REACH, GLIDE_SECONDS.round / 2));
  }
}
