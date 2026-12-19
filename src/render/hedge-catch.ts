import { holdSeconds, type HedgeCatch, type Rig } from '../core/watch';
import { smoothstep } from './noise';
import { project, type View } from './projection';
import { watchPoint } from './watch';

// Keys from the directional struggle paintings. A runner pitches over the
// caught foot and works it loose. A hound rears at the noise, backs away and
// crouches, ears down. Neither performs a damage or death animation.
const steps: Record<Rig, readonly (readonly [number, number])[]> = {
  wire: [[0,0],[.055,1],[.14,2],[.24,3],[.34,4],[.44,9],[.62,10],[.8,11],[1.04,12],
    [1.32,13],[1.52,2],[1.69,3],[1.84,4],[2,9],[2.24,10],[2.49,11],[2.66,12],[2.8,13],[2.92,1]],
  chimes: [[0,1],[.07,2],[.16,5],[.29,6],[.39,7],[.52,8],[.66,9],[.84,10],[1.05,11],
    [1.4,12],[1.73,13],[1.95,2],[2.18,7],[2.34,8],[2.51,9],[2.64,10],[2.76,11],[2.86,12],[2.94,1]],
};

export function catchPose(kind: Rig, age: number, still: boolean) {
  if (still) return {cel:kind === 'wire' ? 10 : 9, forward:0, lean:0};
  let cel = 1;
  for (const [at,key] of steps[kind]) {
    if (age < at) break;
    cel = key;
  }
  const trip = smoothstep(0,.15,age)*(1-smoothstep(.15,.55,age));
  const brace = smoothstep(0,.2,age)*(1-smoothstep(.42,.82,age));
  return kind === 'wire'
    ? {cel, forward: .06*trip, lean:.16*trip}
    : {cel, forward: -.14*brace, lean:-.06*brace};
}

/** Trace the pull along the real entry hedge, even for an animal that would
 * have turned towards a different door. Keep the line behind the feet. */
export function drawCatchLine(ctx: CanvasRenderingContext2D, view: View, caught: HedgeCatch,
  age: number, x: number, y: number, still: boolean) {
  const wire = caught.kind === 'wire';
  const end = wire ? holdSeconds : .68;
  if (age < 0 || age >= end) return;
  const z = view.zoom;
  const at = watchPoint(caught.sector);
  const post = project(view, at.x, at.y);
  const dx = x-post.x;
  const side = Math.sign(dx);
  const offset = (side || 1)*32*z;
  // The posts lie along one of the isometric diagonals.
  const ax = post.x + offset;
  const ay = post.y + (at.inward.x ? -.5 : .5)*offset - 4*z;
  const by = y - (wire ? 6 : 2)*z;
  const tension = still ? 0 : Math.exp(-5*age)*Math.sin(34*age);
  const glint = still ? 0 : 1 - smoothstep(.08,.5,age);
  ctx.save();
  ctx.globalAlpha *= (still ? .78 : (.5+.5*glint)*(1-smoothstep(end-.18,end,age)));
  ctx.beginPath();
  ctx.moveTo(ax,ay);
  ctx.quadraticCurveTo((ax+x)/2,(ay+by)/2 + (3-12*tension)*z,x,by);
  if (wire) {
    ctx.moveTo(x+8*z,by);
    ctx.ellipse(x,by,8*z,3*z,0,0,Math.PI*2);
  }
  ctx.strokeStyle = '#281c12';
  ctx.lineWidth = 3*z;
  ctx.stroke();
  ctx.strokeStyle = glint > .25 ? '#fff1aa' : '#f8cc84';
  ctx.lineWidth = 1.25*z;
  ctx.stroke();
  ctx.restore();
}

/** A local cue remains even with sound off. Contract the arc as the hold
 * ends. It does not orbit, shake, or move when motion is reduced. */
export function drawCatchMark(ctx: CanvasRenderingContext2D, caught: HedgeCatch, age: number,
  x: number, y: number, z: number, still: boolean) {
  const dog = caught.kind === 'chimes';
  const spread = still ? 0 : 1-smoothstep(.1,.55,age);
  const length = still ? 1 : 1-smoothstep(0,holdSeconds,age);
  ctx.save();
  ctx.translate(x,y);
  ctx.scale(z,z);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  for (const side of [-1,1]) {
    if (dog) {
      for (let i=0;i<2;i++) {
        const d = 10 + 5*i + spread*(4+i);
        ctx.moveTo(side*d,-3-3*length);
        ctx.quadraticCurveTo(side*(d+4),0,side*d,3+3*length);
      }
    } else {
      const d = 6+5*spread;
      ctx.moveTo(side*(d+8*length),-3);
      ctx.lineTo(side*d,0);
      ctx.lineTo(side*(d+8*length),3);
    }
  }
  ctx.strokeStyle = '#352011';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.strokeStyle = '#ffdb88';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}
