import { canGrab } from '../core/moon-pack';
import type { Enemy } from '../core/night';
import { wayFor, type WalkWay } from './hero-approach';
import { inView, project, type Point, type View } from './projection';
import { smoothstep } from './noise';

/** Attention at the porch, on the same side of the house as the gate
 * camera. A slightly closer neighbour should not jerk his head around. */
export class HeroWatch {
  private target: number | undefined;
  private bearing: WalkWay | null = null;
  private seen = -Infinity;

  sample(now: number, foot: Point, view: View, crowd: readonly Enemy[]) {
    const previous = this.target;
    let score = Infinity, gap = 5;
    for (const e of crowd) {
      if (!canGrab(e)) continue;
      const dx = e.x - foot.x, dy = e.y - foot.y;
      const distance = Math.hypot(dx, dy);
      if (distance >= 5) continue;
      const p = project(view, e.x, e.y);
      if (!inView(view, p.x, p.y)) continue;
      const rank = distance - (e.id === previous ? .45 : 0);
      if (rank >= score) continue;
      score = rank;
      gap = distance;
      this.bearing = wayFor(dx, dy);
      this.seen = now;
      this.target = e.id;
    }
    if (now - this.seen > .18) {
      this.target = undefined;
      this.bearing = null;
    }
    return { watch: this.bearing, alert: 1 - smoothstep(1.5, 5, gap) };
  }
}
