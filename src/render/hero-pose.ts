import { sprite, type Sprite } from '../engine/assets';
import type { ApproachingHero, Stride, StridePlan, WalkWay } from './hero-approach';
import { calmMotion } from './lighting';
import { smoothstep } from './noise';
import { castSilhouette, contactShadow, SHADOW_RGB } from './shadows';
import type { Point } from './projection';
import anchors from './hero-anchors.json';
import between from './hero-between.json';
import WALK from './hero-walk.json';

type Facing = WalkWay | 'inside_right' | 'inside_left';
const around: readonly Facing[] = [
  'profile_right', 'right', 'inside_right', 'down', 'inside_left',
  'left', 'profile_left', 'up_left', 'away', 'up',
];
const angles: readonly Facing[] = ['profile_right','profile_left','away','inside_right','inside_left'];
const old: readonly Facing[] = ['right','left','down','up','up_left'];
const next = (index:number) => around[(index+around.length)%around.length]!;

export interface Pivot {
  readonly body: Facing;
  readonly gaze: Facing;
  readonly lean: number;
}

export function pivotBetween(from:WalkWay, to:WalkWay, t:number):Pivot {
  const start=around.indexOf(from), delta=around.indexOf(to)-start;
  const arc=delta>5 ? delta-10 : delta< -5 ? delta+10 : delta;
  const body=next(start+Math.round(arc*t));
  const gaze=next(start+Math.round(arc*Math.min(1,t+.22)));
  const lean=(Math.cos(Math.PI*around.indexOf(to)/5)-Math.cos(Math.PI*start/5))*Math.sin(Math.PI*t);
  return {body,gaze,lean};
}

/** Start the turn on the incoming step. The eyes pick up the new heading
 * before the shoulders, the hips pass over the support, then he straightens. */
export function pivotAt(plan:StridePlan, phase:number): Pivot | undefined {
  let prev=plan.legs[0]?.way;
  for (const [i,change] of plan.turns.entries()) {
    if (!prev || prev===change.way) continue;
    // At a fence the boots stop. The turn runs on elapsed time instead.
    if (plan.crossings?.has(i) || plan.crossings?.has(i+1)) {
      prev=change.way;
      continue;
    }
    const gap=Math.abs(around.indexOf(change.way)-around.indexOf(prev));
    const radius=Math.min(.245,.15+.046*Math.min(gap,around.length-gap));
    const offset=phase-change.phase;
    if (Math.abs(offset)<radius) {
      return pivotBetween(prev,change.way,(offset/radius+1)*.5);
    }
    prev=change.way;
  }
  return undefined;
}

interface Pose {
  art: Sprite;
  x:number; y:number; w:number; h:number;
  ax:number; ay:number; size:number;
  marks:readonly number[];
}

// Walking keys begin on a beat. Pivots are centred instead, so a new drawing
// takes half a beat from each neighbour. Both use the same distance clock.
function exposureAt(facing:Facing,beat:number): {slot?:number;cel?:number} | undefined {
  if(facing==='inside_right' || facing==='profile_right') {
    const centre=Math.round(beat);
    return between[facing].find(key=>key.at===centre);
  }
  if(facing==='down' || facing==='right') {
    const track=between[facing];
    let i=track.length-1;
    while(i>0 && track[i]!.at>beat+1e-8)i--;
    return track[i]!;
  }
}

function frame(hero:ApproachingHero,stride:Stride,facing:Facing,still:boolean):Pose {
  const {shot}=hero;
  const arm=Number(shot.oneArmed);
  const pivot=angles.indexOf(facing);
  const phase=(stride.phase%1+1)%1;
  const side=pivot>=0 && sprite('hero_pivots');
  const beat=phase*WALK.frames;
  const sheet=hero.wholePose && !still && stride.halt===undefined && (pivot<0 || side) && sprite('hero_between');
  const exposure=sheet ? exposureAt(facing,beat) : undefined;
  if(sheet && exposure?.slot!==undefined) {
    const {slot}=exposure, {columns,slots}=between;
    const {cellWidth:w,cellHeight:h}=WALK;
    const spec=facing==='right'?WALK.right:WALK.down;
    return {art:sheet,x:(slot%columns)*w,y:(2*Math.floor(slot/columns)+arm)*h,w,h,
      ax:spec.footX,ay:spec.footY,size:spec.height,marks:slots[slot]![arm]!};
  }
  if (side) {
    const row=pivot*2+arm;
    const w=side.w/anchors.pivot[0]!.length,h=side.h/anchors.pivot.length;
    const stop=stride.halt;
    const c=stop===undefined ? (still?2:Math.round(phase*8)%8)
      : still || stop>=5.6 ? 8 : 4*(stride.row??0)+Math.min(2,Math.round(stop/2));
    return {art:side,x:c*w,y:row*h,w,h,ax:112,ay:264,size:246,marks:anchors.pivot[row]![c]!};
  }
  // With the optional extra sheet missing, stay in the original five rows.
  const base=(pivot<0?facing:facing==='away'?'up':facing.endsWith('left')?'left':'right') as WalkWay;
  const variant=2*old.indexOf(base)+arm;
  const halt=stride.halt!==undefined && shot.halts;
  const art=halt||shot.cycle!;
  const spec=WALK[base];
  const cel=halt ? (still?7:Math.min(7,Math.floor(stride.halt!+1e-6)))
    : still?4:exposure?.cel??Math.floor(beat)%WALK.frames;
  const row=2*variant+(halt?(stride.row??0):Math.floor(cel/WALK.columns));
  const w=art.w/WALK.columns, h=art.h/(old.length*4);
  const column=cel%WALK.columns;
  return {art,x:column*w,y:row*h,w,h,ax:spec.footX,ay:spec.footY,size:spec.height,
    marks:(halt?anchors.halt:anchors.walk)[row]![column]!};
}

// The jaw meets the collar a little higher in the rear views. Clip at
// that seam so a turn of the head never exposes a second face.
function headDepth(body:Facing) {
  return body==='away' ? .136 : body==='up' || body==='up_left' ? .145 : .173;
}

function stance(ctx:CanvasRenderingContext2D, f:Pose, k:number, hero:ApproachingHero, stop:number) {
  if(hero.lift>0 || hero.fallen!==undefined) return;
  const x=(f.marks[2]!-f.ax)*k, y=(f.marks[3]!-f.ay)*k;
  const side=Math.abs(x)>8;
  const solid=hero.emergence===undefined ? 1 : smoothstep(.5,.96,hero.emergence);
  contactShadow(ctx,x,y-.3,side?7.2:6,2.4,.51*solid);
  if(stop>.05 || side)contactShadow(ctx,-x,-y*.64,6,2.2,(side ? .24 : .28*stop)*solid);
}

let outline: HTMLCanvasElement | undefined;

/** Project this particular cel, including the raised boot and the correct
 * sleeve, onto the ground layer, before any fence post can cover it. */
export function castHeroStep(ctx:CanvasRenderingContext2D, hero:ApproachingHero, foot:Point, zoom:number,
  sun:Point & {strength:number}) {
  const {stride}=hero;
  if (!stride || !hero.shot.cycle || hero.run || hero.lift || hero.fallen!==undefined || hero.act!==undefined) return;
  const still=calmMotion();
  const light=sun.strength*smoothstep(.6,1,hero.emergence??1)*(1-smoothstep(1,7,stride.halt??0));
  if(light<.01)return;
  if(!outline) {
    outline=document.createElement('canvas');
    outline.width=56;outline.height=64;
  }
  const mask=outline.getContext('2d');
  if(!mask)return;
  mask.clearRect(0,0,56,64);
  const f=frame(hero,stride,(still?undefined:stride.pivot?.body)??stride.way,still);
  const k=52/f.size;
  mask.drawImage(f.art.img,f.x,f.y,f.w,f.h,28-f.ax*k,56-f.ay*k,f.w*k,f.h*k);
  mask.globalCompositeOperation='source-in';
  mask.fillStyle='rgb('+SHADOW_RGB+')';
  mask.fillRect(0,0,56,64);
  mask.globalCompositeOperation='source-over';
  castSilhouette(ctx,outline,foot.x,foot.y,96*zoom,false,.26*light,sun,[.5,56/64]);
}

/** Draw the upper body about the belt, and the head about its own collar.
 * These are rigid painted parts. The boots and their shadows stay registered. */
export function drawHeroStep(ctx:CanvasRenderingContext2D, hero:ApproachingHero, stride:Stride) {
  const still=calmMotion(), pivot=still?undefined:stride.pivot;
  const body=pivot?.body??stride.way;
  const f=frame(hero,stride,body,still), k=78/f.size;
  const stop=smoothstep(4,7,stride.halt??0);
  if (!still) stance(ctx,f,k,hero,stop);
  if (hero.wholePose || still || hero.fallen!==undefined) {
    ctx.drawImage(f.art.img,f.x,f.y,f.w,f.h,-f.ax*k,-f.ay*k,f.w*k,f.h*k);
    return;
  }
  const clock=hero.clock??0, alert=hero.alert??0;
  const breath=Math.sin(clock*(2.45+alert*.9))*.55+Math.sin(clock*1.7)*.15;
  const facing=Math.cos(around.indexOf(body)*Math.PI/5);
  const effort=(hero.fatigue??0)*.85+alert;
  const shift=(pivot?.lean??0)*2.1+stop*Math.sin(clock*1.4)*.7+effort*facing;
  const chest=breath*stop+effort*.75;
  const paint=(from:number,to:number)=>{
    ctx.drawImage(f.art.img,f.x,f.y+from,f.w,to-from,-f.ax*k,(from-f.ay)*k,f.w*k,(to-from)*k);
  };
  const waist=Math.round(f.ay-f.size*.42);
  paint(waist,f.h);
  ctx.save();
  ctx.translate(0,(waist-f.ay)*k);
  ctx.rotate(shift/48);
  ctx.translate(0,-(waist-f.ay)*k+chest);
  const seam=waist+Math.ceil((Math.abs(shift)*.65+Math.max(0,-chest))/k);
  const turn=pivot?.gaze;
  const watch=stop>.95 && alert>0 && Math.sin(clock*2.35)>.64;
  const gaze=turn??(watch?next(around.indexOf(body)+1):body);
  const beat=4*Math.PI*stride.phase;
  const nod=facing*(.022*effort+.021*breath*stop)+.012*Math.sin(beat);
  const neck=Math.round(f.marks[1]!+headDepth(body)*f.size);
  const nx=(f.marks[0]!-f.ax)*k, ny=(neck-f.ay)*k;
  paint(neck,seam);
  ctx.translate(nx,ny);
  ctx.rotate(nod);
  const head=gaze===body ? f : frame(hero,{phase:.25,way:stride.way},gaze,false);
  const scale=78/head.size;
  const chin=Math.round(head.marks[1]!+headDepth(gaze)*head.size);
  const overlap=2+Math.ceil(Math.abs(nod)*head.size*.14);
  // Only the tips of the painted hair lag behind the nod. At rest this
  // follows the breathing rhythm instead of continuing a walk cycle.
  const tuft=Math.round(head.marks[1]!+.044*head.size);
  const sway=(1-stop)*Math.sin(beat-1.1)*.43+stop*breath*.36;
  ctx.drawImage(head.art.img,head.x,head.y,head.w,tuft+1,
    -head.marks[0]!*scale+sway,-chin*scale,head.w*scale,(tuft+1)*scale);
  ctx.drawImage(head.art.img,head.x,head.y+tuft,head.w,chin+overlap-tuft,
    -head.marks[0]!*scale,(tuft-chin)*scale,head.w*scale,(chin+overlap-tuft)*scale);
  ctx.restore();
}
