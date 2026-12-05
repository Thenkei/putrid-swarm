import { idx } from '../core/map';
import type { Cell } from '../core/types';
import { project, type View } from './projection';

type Segment = readonly [Cell, Cell];

export interface YardRouteChange {
  readonly removed: readonly Segment[];
  readonly added: readonly Segment[];
}

/** Only highlight the stretches that a preview actually changes. */
export function yardRouteChange(before: readonly Cell[][], after: readonly Cell[][]): YardRouteChange | undefined {
  const segments = (routes: readonly Cell[][]): Map<string, Segment> => {
    const result = new Map<string, Segment>();
    for (const route of routes) {
      for (let i = 1; i < route.length; i++) {
        const from = route[i - 1]!;
        const to = route[i]!;
        const a = idx(from.x, from.y);
        const b = idx(to.x, to.y);
        result.set(`${Math.min(a, b)}:${Math.max(a, b)}`, [from, to]);
      }
    }
    return result;
  };
  const previous = segments(before);
  const next = segments(after);
  const removed = Array.from(previous).filter(([key]) => !next.has(key)).map(([, segment]) => segment);
  const added = Array.from(next).filter(([key]) => !previous.has(key)).map(([, segment]) => segment);
  return removed.length || added.length ? { removed, added } : undefined;
}

export function drawYardRouteChange(ctx: CanvasRenderingContext2D, view: View, change: YardRouteChange): void {
  const zoom = view.zoom;
  ctx.save();
  ctx.lineDashOffset = 0;
  const draw = (segments: readonly Segment[], color: string, dash: number[]) => {
    ctx.beginPath();
    for (const [from, to] of segments) {
      const a = project(view, from.x + .5, from.y + .5);
      const b = project(view, to.x + .5, to.y + .5);
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
    }
    ctx.setLineDash([]);
    ctx.lineWidth = Math.max(3, 5 * zoom);
    ctx.strokeStyle = '#281c19';
    ctx.stroke();
    ctx.setLineDash(dash);
    ctx.lineWidth = Math.max(1.5, 2.4 * zoom);
    ctx.strokeStyle = color;
    ctx.stroke();
  };
  draw(change.removed, '#e1d3bb', [1 * zoom, 6 * zoom]);
  draw(change.added, '#ffc86b', []);
  ctx.restore();
}
