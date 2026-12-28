import { smoothstep } from './noise';
import { project, depthOf, type View } from './projection';
import { GATE_HEDGE, type GateHedge } from './gate-hedge';
import { vegetationView } from './vegetation';

/** The fox slips across the outer two shrubs. The rest of the hedge follows the path to the house. */
export function foxHedge(ctx: CanvasRenderingContext2D, view: View, age: number | null, still: boolean, passage?: GateHedge) {
  const z = view.zoom;
  const items = GATE_HEDGE.map(({ x, y, foxAt, species, height }, index) => ({
    depth: depthOf(view.rot, x, y) + .06,
    draw() {
      const face = vegetationView('yard_flora', species, false, view.rot);
      if (!face) return;
      const p = project(view, x, y);
      const t = age !== null && foxAt !== null ? age - foxAt : -1;
      // The hidden animal parts the crown first. The released tips overshoot the resting stems.
      const parted = smoothstep(0, .14, t) * (1 - smoothstep(.17, .45, t));
      const release = Math.max(0, t - .28);
      const rebound = t > .28 && t < 1 ? Math.sin(release * 21) * Math.exp(-6 * release) * (1 - smoothstep(.78, 1, t)) : 0;
      const press = passage?.bend(index) ?? 0;
      const push = (still ? 0 : .29 * parted - .19 * rebound) + press * (still ? .22 : .68);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.scale(z, z);
      ctx.transform(face.mirror ? -1 : 1, 0, (view.rot ? 1 : -1) * push, 1, 0, 0);
      const h = height / face.foot[1], w = h * face.art.w / face.art.h;
      ctx.drawImage(face.art.img, -w * face.foot[0], -h * face.foot[1], w, h);
      ctx.restore();
    }
  }));
  if (age === null || age < .77 || age > 1.87) return items;
  const u = still ? .55 : smoothstep(.77, 1.87, age), x = 7.73 + .65 * u, y = 17.20 - 1.34 * u;
  items.push({
    depth: depthOf(view.rot, x, y), draw() {
      const p = project(view, x, y);
      ctx.save();
      if (!still) ctx.globalAlpha *= smoothstep(.77, .90, age) * (1 - smoothstep(1.65, 1.87, age));
      ctx.translate(p.x, p.y);
      ctx.scale(view.rot ? -z : z, z);
      // It slips below the bottom rail: expose the tail between two rooted clumps.
      ctx.beginPath();
      ctx.rect(-30, -21, 48, 21);
      ctx.clip();
      ctx.translate(0, 6 - 10 * Math.sin(u * Math.PI));
      const curl = still ? 0 : 4.8 * Math.sin(Math.PI * u) * Math.sin(2.6 * Math.PI * u);
      // The base follows the haunches. Only the far end of the brush flexes.
      ctx.rotate(-.12 - (still ? 0 : .13 * Math.sin(u * 7)));
      ctx.fillStyle = '#6c3822';
      ctx.beginPath();
      ctx.moveTo(6, -6);
      ctx.quadraticCurveTo(0, -14, -8, -8 + .25 * curl);
      ctx.quadraticCurveTo(-15, -4 + .68 * curl, -23, -7 + curl);
      ctx.quadraticCurveTo(-17, 1 + .72 * curl, -8, 1 + .25 * curl);
      ctx.quadraticCurveTo(1, 1, 6, -6);
      ctx.fill();
      ctx.fillStyle = '#c3723c';
      ctx.beginPath();
      ctx.moveTo(4, -7);
      ctx.quadraticCurveTo(-3, -11, -10, -5 + curl * .36);
      ctx.lineTo(-16, -3 + curl * .67);
      ctx.quadraticCurveTo(-6, 0, 4, -7);
      ctx.fill();
      ctx.strokeStyle = '#945632';
      ctx.lineWidth = .65;
      ctx.beginPath();
      ctx.moveTo(-12, -5 + curl * .48);
      ctx.quadraticCurveTo(-5, -8, 2, -8);
      ctx.moveTo(-12, -3 + curl * .48);
      ctx.quadraticCurveTo(-5, -3, 0, -6);
      ctx.stroke();
      ctx.fillStyle = '#dcc8a3';
      ctx.beginPath();
      ctx.moveTo(-15, -5 + .66 * curl);
      ctx.lineTo(-23, -7 + curl);
      ctx.quadraticCurveTo(-20, -2 + .88 * curl, -13, .52 * curl);
      ctx.lineTo(-15, -3 + .66 * curl);
      ctx.lineTo(-12, -3);
      ctx.fill();
      ctx.restore();
    }
  });
  return items;
}
