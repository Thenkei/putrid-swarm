import type { SectorId } from '../core/types';
import { charges, type Rig, type SetRig } from '../core/watch';
import { sprite } from '../engine/assets';
import { project, TW, type View } from './projection';
import { rattlePoint } from './rattle';
import { castShadow } from './shadows';

/** Between the edge and the tins, outside the buildable grid. Both can share a hedge. */
export function watchPoint(sector: SectorId) {
  const { x, y, inward } = rattlePoint(sector);
  return { x: x - inward.x, y: y - inward.y, inward };
}

export function drawWatch(ctx: CanvasRenderingContext2D, view: View, rig: SetRig) {
  const { x, y, inward } = watchPoint(rig.sector);
  const a = project(view, x + inward.y, y - inward.x);
  const b = project(view, x - inward.y, y + inward.x);
  const [left,right] = a.x < b.x ? [a,b] : [b,a];
  ctx.save();
  ctx.translate(left.x,left.y);
  ctx.scale(view.zoom,view.zoom);
  drawRig(ctx, rig.kind, rig.left, (right.y - left.y) / view.zoom);
  ctx.restore();
}

/** The drawing on the work order and the actual object share the same parts.
 * One brass sleeve or wound spring comes off for every catch. */
export function drawRig(ctx: CanvasRenderingContext2D, kind: Rig, left: number, rise: number) {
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
  const cord = (t: number) => rise*t + (left ? 7 : tie*3.5)*t*(1-t);
  ctx.beginPath();
  ctx.moveTo(0,0);
  ctx.quadraticCurveTo(span/2,2*cord(.5)-rise/2,span,rise);
  ctx.strokeStyle = '#241912';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.strokeStyle = left ? '#f3d9a0' : '#97795c';
  ctx.lineWidth = 1;
  ctx.stroke();
  for (let i=0; i<left; i++) {
    const t = (i+1)/(charges+1);
    ctx.save();
    ctx.translate(span*t,cord(t));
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
      ctx.rotate(Math.atan2(rise,span));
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
