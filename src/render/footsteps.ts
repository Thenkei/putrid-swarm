import { trackCell, type TraceMark } from '../core/night-tracks';
import { project, type View } from './projection';

/** White chalk on the ground, below trees, devices and the build preview. */
export function drawFootsteps(ctx: CanvasRenderingContext2D, view: View, { track, step }: TraceMark) {
  const scale = view.zoom;
  ctx.save();
  ctx.lineWidth = 3.8;
  ctx.strokeStyle = '#281806';
  ctx.fillStyle = '#fff4d8';
  const oval = (x: number, y: number, w: number, h: number, angle = 0) => {
    ctx.beginPath();
    ctx.ellipse(x, y, w, h, angle, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fill();
  };
  const cell = (i: number) => {
    const { x, y } = trackCell(track.cells[i]!);
    return project(view, x + .5, y + .5);
  };
  // Trace only one set of marks when a neighbour retraces the same strip many times.
  const drawn = new Set<number>();
  for (let i = 0; i < track.cells.length; i++) {
    const id = track.cells[i]!;
    if (i !== step && (id === track.cells[step] || drawn.has(id))) continue;
    drawn.add(id);
    const p = cell(i);
    const a = i > 0 ? cell(i - 1) : p, b = i < track.cells.length - 1 ? cell(i + 1) : p;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(scale, scale);
    if (i === step) {
      ctx.beginPath();
      ctx.ellipse(0, 0, 24, 14, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#fff8d8';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.strokeStyle = '#281806';
      ctx.lineWidth = 3.8;
    }
    ctx.rotate(Math.atan2(b.y - a.y, b.x - a.x));
    if (track.type === 'dog') {
      oval(-2, 0, 4, 5);
      for (let j = -1; j <= 1; j++) oval(5 - Math.abs(j) * 2, j * 5, 2, 1.65);
    } else if (track.type === 'deer' || track.type === 'boar') {
      for (const sign of [-1, 1]) oval(0, sign * 3.7, 7, 2.8, -sign * .25);
    } else if (track.type === 'mower') {
      for (const sign of [-1, 1]) oval(0, sign * 6, 8, 2.5);
    } else {
      ctx.translate(0, (i % 2 ? 1 : -1) * 3);
      oval(3, 0, 5.2, 3.8);
      oval(-5, 0, 2.8, 3);
    }
    ctx.restore();
  }
  ctx.restore();
}
