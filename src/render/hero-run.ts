import { sprite } from '../engine/assets';
import type { ApproachingHero, WalkWay } from './hero-approach';
import { groundTerrainAt } from './terrainfield';
import { hash2 } from './noise';
import { calmMotion } from './lighting';
import type { Point, View } from './projection';
import { contactShadow } from './shadows';

export const RUN_STRIDE = 2.5;
// Row of the two-armed run, then its ground heading in tools/hero-run.mjs.
const views: Record<WalkWay, readonly [number, number, number]> = {
  right:[0,.78,.626], left:[2,-.78,.626], down:[4,0,1],
  up:[6,.78,-.626], up_left:[8,-.78,-.626], away:[10,0,-1],
  profile_right:[12,1,0], profile_left:[14,-1,0],
};

/** Darken only the sole bearing weight. At toe-off the flecks fall
 * behind by the same distance that the boots gain on the ground. */
function tread(ctx:CanvasRenderingContext2D, hero:ApproachingHero, phase:number, fx:number, fy:number) {
  const pose=Math.floor(phase*12+1e-8), stance=pose%6;
  if(stance<4) {
    const along=54-36*stance, across=Math.floor(pose/6)%2?-17:17;
    contactShadow(ctx,fx*along-fy*across,.48*(fy*along+fx*across),23,7,stance===3?.24:.48);
  }
  const kick=(phase-.25)*2;
  const step=Math.floor(kick), t=kick-step;
  const ground=groundTerrainAt(hero.position.x,hero.position.y);
  const leaves=ground==='grass'||ground==='forest';
  ctx.save();
  ctx.globalAlpha*=.78*(1-t*t);
  for(let i=0;i<3;i++) {
    const spin=hash2(step,i,72);
    const behind=54+(216+spin*40)*t;
    const side=(step%2?-17:17)+(spin-.5)*t*64;
    const x=-fx*behind-fy*side;
    const y=.48*(side*fx-behind*fy)-4*t*(1-t)*(10+spin*(leaves?35:18));
    ctx.fillStyle=leaves ? (i?'#ad7331':'#d99f4e') : (i?'#948475':'#573b2c');
    ctx.beginPath();
    ctx.ellipse(x,y,leaves?6:3,2,spin*6+t*4,0,Math.PI*2);
    ctx.fill();
  }
  ctx.restore();
}

/** The two arm variants share their boots and flight. Hold a planted
 * running pose for reduced motion. The existing halt handles both ends. */
export function drawHeroRun(ctx: CanvasRenderingContext2D, hero: ApproachingHero, foot: Point, view: View): boolean {
  const { stride } = hero;
  if (!stride || stride.halt !== undefined) return false;
  const art = sprite('hero_run');
  if (!art) return false;
  const reduced = calmMotion();
  const pivot = reduced ? undefined : stride.pivot;
  const body = pivot?.body ?? stride.way;
  const facing = body==='inside_left' || body==='inside_right' ? stride.way : body;
  const [base,fx,fy] = views[facing];
  const row = base + Number(hero.shot.oneArmed);
  const cel = reduced ? 1 : Math.floor(stride.phase * 12 + 1e-8) % 12;
  const k = view.zoom * 78 / 304;
  // The baker places the ground point at (179,315) before scaling by .625.
  const size = 224 / .625;
  ctx.save();
  ctx.translate(foot.x, foot.y - hero.lift*view.zoom);
  ctx.scale(k,k);
  if (!reduced) tread(ctx, hero, stride.phase, fx, fy);
  if (pivot) ctx.rotate(pivot.lean * .032);
  ctx.drawImage(art.img, cel * art.w / 12, row * art.h / 16, art.w / 12, art.h / 16,
    -179, -315, size, size);
  ctx.restore();
  return true;
}
