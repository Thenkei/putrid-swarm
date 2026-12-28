import type { SectorId } from '../core/types';
import { charges, type Rig, type SetRig } from '../core/watch';
import { sprite } from '../engine/assets';
import { project, TW, type View } from './projection';
import { rattlePoint } from './rattle';
import { castShadow } from './shadows';
import { smoothstep } from './noise';

/** Between the edge and the tins, outside the buildable grid. Both can share a hedge. */
export function watchPoint(sector: SectorId) {
  const { x, y, inward } = rattlePoint(sector);
  return { x: x - inward.x, y: y - inward.y, inward };
}

/** Keep the outer spawn on the monitor. In the isometric view an equal
 * and opposite offset on the two world axes pans horizontally only. */
export function hedgeView(view: View, sector: SectorId): View {
  const offset = sector === 'portail' || sector === 'verger' ? -1 : 1;
  return { ...view, cx: view.cx + offset, cy: view.cy - offset };
}

/** Response of a line held at both ends. The last catch leaves it slack.
 * All parts use simulation time, including in paused camera stills. */
export function springMotion(age: number, dropped: boolean) {
  const pulse = age >= 0 && age < .9 ? Math.exp(-5 * age) * (1 - smoothstep(.7,.9,age)) : 0;
  const tug = pulse ? pulse * Math.sin(age * 35) : 0;
  return { tug, drop: dropped ? smoothstep(0,.28,age) : 0, ring: pulse ? pulse * Math.sin(age * 17) : 0 };
}

export function drawWatch(ctx: CanvasRenderingContext2D, view: View, rig: SetRig, time: number, still: boolean) {
  const { x, y, inward } = watchPoint(rig.sector);
  const a = project(view, x + inward.y, y - inward.x);
  const b = project(view, x - inward.y, y + inward.x);
  const [left,right] = a.x < b.x ? [a,b] : [b,a];
  ctx.save();
  ctx.translate(left.x,left.y);
  ctx.scale(view.zoom,view.zoom);
  const age = still || rig.struckAt === undefined ? Infinity : time - rig.struckAt;
  drawRig(ctx, rig.kind, rig.left, (right.y - left.y) / view.zoom, age);
  ctx.restore();
}

/** The drawing on the work order and the actual object share the same parts.
 * One brass sleeve or wound spring comes off for every catch. */
export function drawRig(ctx: CanvasRenderingContext2D, kind: Rig, left: number, rise: number, age = Infinity) {
  const stake = sprite('rattle_stake');
  if (!stake) return;
  const bells = kind === 'chimes';
  const height = bells ? 43 : 30;
  const width = height * stake.w / stake.h;
  const tie = height - 8;
  const span = TW;
  const post = (x: number,y: number) => {
    castShadow(ctx, 'rattle_stake', x, y, height, false, .24);
    ctx.drawImage(stake.img,x-width/2,y-height,width,height);
    ctx.fillStyle = '#501e12';
    ctx.fillRect(x-4,y-tie-3,8,7);
    ctx.fillStyle = '#e19744';
    ctx.fillRect(x-4,y-tie-2,7,3);
  };
  post(0,0);
  post(span,rise);
  ctx.save();
  ctx.translate(0,-tie);
  const {tug,drop,ring} = springMotion(age, left === 0);
  const sag = 7 + (tie*3.5 - 7)*drop - 24*tug;
  const cord = (t: number) => rise*t + sag*t*(1-t);
  ctx.beginPath();
  ctx.moveTo(0,0);
  ctx.quadraticCurveTo(span/2,2*cord(.5)-rise/2,span,rise);
  ctx.strokeStyle = '#241912';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.strokeStyle = left ? '#f3d9a0' : '#97795c';
  ctx.lineWidth = 1;
  ctx.stroke();
  // The released tube or spring separates from its tie and falls under
  // gravity. Its shadow stays on the grass rather than following its arc.
  const falling = left < charges && age >= 0 && age < .52;
  for (let i=0; i<left + Number(falling); i++) {
    const t = (i+1)/(charges+1);
    ctx.save();
    if (i === left) {
      const dx = (i === 1 ? -1 : 1) * 26 * age;
      const ground = rise*t + tie;
      ctx.globalAlpha *= 1 - smoothstep(.36,.52,age);
      ctx.fillStyle = '#21120977';
      ctx.beginPath();
      ctx.ellipse(span*t+dx,ground,6,2,0,0,Math.PI*2);
      ctx.fill();
      const fall = Math.min(tie - 4, 7*t*(1-t) - 48*age + 360*age*age);
      ctx.translate(span*t+dx,rise*t+fall);
      ctx.rotate(Math.min(1,age/.32) * (bells ? 1.5 : 3.4));
    } else {
      ctx.translate(span*t,cord(t));
      ctx.rotate(bells ? ring * (.66 + .11*i) : Math.atan2(sag*(1-2*t)+rise,span));
    }
    if (bells) {
      const length = i === 1 ? 18 : 13;
      ctx.fillStyle = '#25170e';
      ctx.fillRect(-1,0,2,6);
      ctx.fillRect(-4,4,8,length);
      ctx.fillStyle = '#aa5821';
      ctx.fillRect(-3,5,6,length-3);
      ctx.fillStyle = '#ffdb78';
      ctx.fillRect(-2,5,2,length-4);
      ctx.fillRect(-4,length,8,2);
    } else {
      ctx.fillStyle = '#2a201a';
      ctx.fillRect(-6,-4,12,8);
      for (let j=-4; j<=4; j+=3) {
        ctx.fillStyle = '#7b8b8b';
        ctx.fillRect(j,-3,2,6);
        ctx.fillStyle = '#f9e8bc';
        ctx.fillRect(j,-3,2,3);
      }
    }
    ctx.restore();
  }
  ctx.restore();
}
