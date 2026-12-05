import { CUB_LEAVES_LINE, CUB_REACHES_WOOD, type CubPose } from '../core/moon-pack';
import { cub } from './moon-pack';
import { calmMotion } from './lighting';
import { CLOTHESLINE, TRACKS } from '../core/map';
import { SECTOR_IDS } from '../core/types';
import { cameraView, depthOf, project, unproject, type Point, type View } from './projection';
import type { Enemy } from '../core/night';
import { computeField, traceRoute } from '../core/pathing';
import { sprite } from '../engine/assets';
import type { ApproachingHero } from './hero-approach';
import { groundPaw } from './pack-tracks';
import { drawBarnLaundry, laundryMount, laundryX, zombieClothContacts } from './moon-laundry';
import { smoothstep } from './noise';
import { lightPool } from './epic-night-light';

export const moonSectors = ['verger', 'grange', 'portail'] as const;
export type MoonSector = typeof moonSectors[number];
type Paint = (ctx: CanvasRenderingContext2D) => void;
/** One print the cub left: when it was left on its run, and which way it was heading on the screen. */
export interface Print extends Point { age:number; turn:number }
export interface MoonLot {
  hero:ApproachingHero|null;
  elapsed:number;
  held:boolean;
  struck:number|null;
  /** Where the lot camera looks. The whole lot when absent. */
  view?:View;
  /** The cub's prints in the order they were left, how far its run has got, and how fresh each stretch still is. */
  spoor:readonly Print[];
  cubAge:number;
  fresh:readonly [number,number,number];
  attack?:{attackers:ReadonlyMap<number,Enemy>; point:Point; age:number};
}
export type MoonCamera = (canvas: HTMLCanvasElement, sector: MoonSector, paint?: Paint, lot?:MoonLot) => readonly Enemy[]|void;
export function porchAttack({attackers,point,age}:NonNullable<MoonLot['attack']>,patrol:readonly Enemy[]) {
  return patrol.map(walker=>{
    const e=attackers.get(walker.id);
    if(!e)return walker;
    const dx=point.x-e.x, dy=point.y-e.y, d=Math.hypot(dx,dy);
    const stop=Math.max(0,d-.30-(e.id%3)*.09);
    const step=Math.min(stop,age*2.8), close=step>=stop;
    const reach=step/Math.max(.001,d);
    return {...e,x:e.x+dx*reach,y:e.y+dy*reach,fx:dx/Math.max(.001,d),fy:dy/Math.max(.001,d),
      action:close?'attack' as const:'walk' as const,gripTarget:null,
      travel:e.travel+step,actionSeconds:Math.max(0,age-stop/2.8)};
  });
}
export const lotView:View={rot:0,x:0,y:0,w:900,h:420,cx:10.15,cy:11.15,zoom:.82};
/** The lot camera closer in: the ground point lands at the given place of the frame, its centre by default. */
export function lotLens(focus:Point,zoom:number,sx=lotView.w/2,sy=lotView.h/2):View {
  const view={...lotView,zoom,cx:focus.x,cy:focus.y};
  const centre=unproject(view,lotView.w-sx,lotView.h-sy);
  return {...view,cx:centre.gx,cy:centre.gy};
}
/** Part of the way from one framing to another. */
export const easeLens=(from:View,to:View,share:number):View=>({...to,cx:from.cx+(to.cx-from.cx)*share,cy:from.cy+(to.cy-from.cy)*share,zoom:from.zoom+(to.zoom-from.zoom)*share});
/** The run falls into three stretches, each going cold on its own clock: past the house, down the drive, at the edge of the wood. */
export const SPOOR_STRETCHES=[24.5,29.5] as const;
const stretchOf=(age:number)=>age<SPOOR_STRETCHES[0]?0:age<SPOOR_STRETCHES[1]?1:2;
/** The prints of a planned run. Nothing is left in the air over a fence. */
export function cubSpoor(cubAt:(age:number)=>CubPose|null):Print[] {
  const prints:Print[]=[];
  for(let age=CUB_LEAVES_LINE+.35,i=0;age<CUB_REACHES_WOOD;age+=.3,i++){
    const at=cubAt(age), next=cubAt(age+.1);
    if(!at||!next||at.lift>3)continue;
    const a=project(lotView,at.x,at.y), b=project(lotView,next.x,next.y);
    const dx=next.x-at.x, dy=next.y-at.y, length=Math.hypot(dx,dy)||1, side=i%2?.11:-.11;
    prints.push({x:at.x-dy/length*side,y:at.y+dx/length*side,age,turn:Math.atan2(b.y-a.y,b.x-a.x)+Math.PI/2});
  }
  return prints;
}
export const tinPoint={x:18.26,y:13.85};
export const trackPoint={x:7.5,y:19.1};
export function walkRoute(points:readonly Point[], distance:number) {
  let a=points[0]!;
  for(const b of points.slice(1)) {
    const dx=b.x-a.x, dy=b.y-a.y, length=Math.hypot(dx,dy);
    if(length>0 && distance<length) return {x:a.x+dx*distance/length,y:a.y+dy*distance/length,fx:dx/length,fy:dy/length,done:false};
    distance-=length;a=b;
  }
  return {...a,fx:-1,fy:0,done:true};
}
// Once the desk is held, continue the visible pursuit from the actual attackers' feet.
export function lotPatrol() {
  let routes:{enemy:Enemy; points:Point[]}[]=[], start=0, destination:Point|null=null;
  function walkers(time:number) {
    return routes.map(({enemy,points})=>{
      const elapsed=Math.max(0,time-start);
      const distance=Math.max(0,elapsed-Math.max(enemy.stunnedFor,enemy.nettedFor))*Math.max(enemy.def.speed*.75,enemy.moveSpeed);
      const p=walkRoute(points,distance);
      return {...enemy,...p,stunnedFor:Math.max(0,enemy.stunnedFor-elapsed),nettedFor:Math.max(0,enemy.nettedFor-elapsed),
        travel:enemy.travel+distance,action:p.done||distance===0?'idle' as const:'walk' as const};
    });
  }
  return (lot:MoonLot,enemies:readonly Enemy[],blocked:Set<number>)=>{
    if(!lot.held)return enemies;
    const goal=lot.struck===null?trackExit:tinPoint;
    if(destination!==goal){
      const current=destination?walkers(lot.elapsed):enemies;
      destination=goal;start=lot.elapsed;
      const field=computeField({x:Math.floor(goal.x),y:Math.floor(goal.y)},{costly:blocked,costlyPenalty:9});
      routes=current.filter(e=>e.alive).map(enemy=>{
        const cells=traceRoute(field,{x:Math.floor(enemy.x),y:Math.floor(enemy.y)});
        return {enemy,points:[{x:enemy.x,y:enemy.y},...cells.slice(1).map(c=>({x:c.x+.5,y:c.y+.5})),goal]};
      });
    }
    return walkers(lot.elapsed);
  };
}
export const trackExit={x:1.5,y:21.2};
export function lotDetails(ctx:CanvasRenderingContext2D,view:View,lot:MoonLot) {
  const p=project(view,tinPoint.x,tinPoint.y);
  return [{depth:depthOf(view.rot,tinPoint.x,tinPoint.y)+.55,draw(){
    const tins=sprite('rattle_tins'), stake=sprite('rattle_stake');
    if(!tins)return;
    const age=lot.struck===null?2:lot.elapsed-lot.struck;
    const z=view.zoom,h=25*z,w=h*tins.w/tins.h;
    ctx.save();ctx.translate(p.x,p.y);
    ctx.fillStyle='#211c1966';ctx.beginPath();ctx.ellipse(3*z,0,13*z,4*z,0,0,2*Math.PI);ctx.fill();
    if(stake){const postH=34*z,postW=postH*stake.w/stake.h;ctx.drawImage(stake.img,-postW*.55,-postH,postW,postH);}
    ctx.translate(0,-29*z);ctx.rotate(age<1&&!calmMotion()?Math.sin(age*23)*(1-age)*.48:0);
    ctx.drawImage(tins.img,-w*.56,-h*.045,w,h);ctx.restore();
  }}, {depth:0,draw(){
    const counts=[0,0,0], seen=[0,0,0];
    for(const print of lot.spoor)counts[stretchOf(print.age)]!++;
    for(const print of lot.spoor){
      const stretch=stretchOf(print.age), order=seen[stretch]!++/Math.max(1,counts[stretch]!);
      if(print.age>lot.cubAge)continue;
      // Each stretch goes cold one print after another, the oldest first.
      const fresh=Math.max(0,Math.min(1,(lot.fresh[stretch]!-(1-order)*.78)/.22));
      if(fresh<=0)continue;
      const paw=project(view,print.x,print.y);
      ctx.save();ctx.globalAlpha=fresh;
      lightPool(ctx,paw.x,paw.y,11*view.zoom,5.4*view.zoom,'#c9d6d052');
      groundPaw(ctx,paw.x,paw.y,view.zoom*.6,print.turn,true);
      ctx.restore();
    }
  }}];
}
export interface MoonAction { sector: MoonSector; paint: Paint }
export const feedNumber = (sector: MoonSector) => String(SECTOR_IDS.indexOf(sector) + 1).padStart(2, '0');

// Feet on the campaign grid; local coordinates use the original animation cels.
// The night-seven witness uses the driveway. The clothesline stands on grass along the northern edge.
const spots = {
  portail: { gx:(TRACKS.gate.x0+TRACKS.gate.x1)/2, gy:20.6, x:350, y:307, scale:.31, zoom:1.73, screenX:375, screenY:325 },
  grange: { gx:CLOTHESLINE.x, gy:CLOTHESLINE.y, ...laundryMount, zoom:1.82, screenX:480, screenY:277 },
  verger: { gx:3.85, gy:8.7, x:440, y:338, scale:.39, zoom:1.66, screenX:475, screenY:284 },
};

export function moonView(sector: MoonSector, pup?: CubPose | null): View {
  if (pup) {
    const view:View = {rot:0,x:0,y:0,w:900,h:420,zoom:1.43,cx:pup.x,cy:pup.y};
    const centre = unproject(view,view.w/2-85,view.h/2-42);
    return {...view,cx:centre.gx,cy:centre.gy};
  }
  const spot = spots[sector];
  const view = cameraView(sector, { x:0,y:0,w:900,h:420 }, spot.zoom);
  const p = project(view,spot.gx,spot.gy);
  const centre = unproject(view, view.w/2+p.x-spot.screenX, view.h/2+p.y-spot.screenY);
  return { ...view, cx:centre.gx, cy:centre.gy };
}

export function moonPixel(sector: MoonSector, x: number, y: number) {
  const s = spots[sector], k = s.zoom*s.scale;
  return { x:s.screenX+(x-s.x)*k, y:s.screenY+(y-s.y)*k };
}

export function moonScenery(ctx: CanvasRenderingContext2D, view: View, sheet: boolean, age: number | null, pup:CubPose|null, time: number, enemies: readonly Enemy[], action?: MoonAction) {
  const props = moonSectors.flatMap(sector => {
    const active = action?.sector === sector;
    if (!active && sector !== 'grange') return [];
    const s = spots[sector];
    const p = project(view,s.gx,s.gy);
    const k = view.zoom*s.scale;
    if (p.x < view.x-470*k || p.x > view.x+view.w+470*k || p.y < view.y-100*k || p.y > view.y+view.h+280*k) return [];
    const reversed = view.rot !== (sector === 'verger' ? 1 : 0);
    return [{ depth:depthOf(view.rot,s.gx,s.gy), draw() {
      ctx.save();
      ctx.translate(p.x,p.y); ctx.scale(active && reversed ? -k : k,k); ctx.translate(-s.x,-s.y);
      if (active) action.paint(ctx);
      else {
        const pressure = pup ? (1 - smoothstep(.45, .82, Math.abs(pup.y - s.gy))) *
          (1 - smoothstep(1.35, 1.9, Math.abs(pup.x - s.gx))) : 0;
        const localX = pup && pressure > 0 ? laundryX(pup.x, view.rot) : null;
        const facing = (pup?.facing ?? 0) * (view.rot === 0 ? 1 : -1);
        drawBarnLaundry(ctx, localX, (localX ?? 0) - 17 * facing, time, pressure, sheet,
          sheet ? zombieClothContacts(enemies, view.rot) : [], view.rot);
      }
      ctx.restore();
    } }];
  });
  if (pup && age !== null && age < CUB_REACHES_WOOD) {
    const foot = project(view,pup.x,pup.y);
    const paint = (alpha:number) => {
      ctx.save(); ctx.globalAlpha*=alpha; ctx.translate(foot.x,foot.y); ctx.scale(view.zoom*.58,view.zoom*.58);
      ctx.translate(0,-338);
      cub(ctx,0,view.rot === 0 ? pup.facing : -pup.facing,calmMotion() ? 0 : age,age > CUB_LEAVES_LINE,pup.lift);
      ctx.restore();
    };
    props.push({ depth:depthOf(view.rot,pup.x,pup.y)-.02, draw() {
      // A pale pool under it: the one thing in the yard the moon picks out.
      lightPool(ctx,foot.x,foot.y-9*view.zoom,34*view.zoom,15*view.zoom,'#dfe9e052');
      paint(1);
    } });
    // The pack on its heels must never swallow it: it shows through whatever runs in front.
    if (age > CUB_LEAVES_LINE) props.push({ depth:1e6, draw() { paint(.72); } });
  }
  return props;
}
