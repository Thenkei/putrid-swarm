import { sprite, type Sprite } from '../engine/assets';
import type { ApproachingHero, Stride, StridePlan, WalkWay } from './hero-approach';
import { calmMotion } from './lighting';
import { smoothstep } from './noise';
import { castSilhouette, contactShadow, SHADOW_RGB } from './shadows';
import { world, type Point } from './projection';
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
const east: Record<Facing, number> = {
  profile_right:1,right:.86,inside_right:.42,down:0,inside_left:-.42,
  left:-.86,profile_left:-1,up_left:-.86,away:0,up:.86,
};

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

// Hold the painted sole over its heel strike as the hips move forward.
// The lowest mark can switch to the swinging boot near the passing pose,
// so release early and limit the correction on mismatched drawings.
function stepBalance(hero:ApproachingHero, stride:Stride, body:Facing, f:Pose) {
  const k=78/f.size;
  const soleX=(f.marks[2]!-f.ax)*k, soleY=(f.marks[3]!-f.ay)*k;
  const heel=Math.floor(2*stride.phase+1e-9)/2;
  const support=1-smoothstep(.08,.24,stride.phase-heel);
  let dx=0, dy=0;
  if(hero.plant && support>0) {
    const heelFrame=frame(hero,{way:stride.way,phase:heel},body,false);
    const shift=world(0,hero.plant.x-hero.position.x,hero.plant.y-hero.position.y);
    const x=shift.x+(heelFrame.marks[2]!-heelFrame.ax)*78/heelFrame.size-soleX;
    const y=shift.y+(heelFrame.marks[3]!-heelFrame.ay)*78/heelFrame.size-soleY;
    const strength=support*2.35/Math.max(2.35,Math.hypot(x,y));
    dx=x*strength;
    dy=y*strength;
  }
  // Lead the painted turn with the head, by leaning the complete drawing
  // about the boot. Return upright on the exact boarding and climb poses.
  const pivot=stride.pivot;
  const look=pivot ? east[pivot.gaze]-east[body] : 0;
  const strideLean=.009*Math.sin(4*Math.PI*stride.phase);
  const push=hero.emergence===undefined ? 0 : .026*Math.sin(Math.PI*hero.emergence);
  const effort=(hero.shot.oneArmed ? .007 : 0)+.011*(hero.fatigue??0);
  const stop=smoothstep(0,5,stride.halt??0);
  const tilt=(.025*look+.013*(pivot?.lean??0)+(push+strideLean+effort)*east[body]-dx/84)*(1-stop);
  return {soleX,soleY,dx,dy,tilt};
}

function balance(ctx:CanvasRenderingContext2D, hero:ApproachingHero, stride:Stride, body:Facing, f:Pose) {
  const {soleX,soleY,dx,dy,tilt}=stepBalance(hero,stride,body,f);
  ctx.translate(soleX+dx,soleY+dy);
  ctx.rotate(tilt);
  ctx.translate(-soleX,-soleY);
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
  const body=(still?undefined:stride.pivot?.body)??stride.way;
  const f=frame(hero,stride,body,still), k=78/f.size;
  mask.save();
  mask.translate(28,56);
  mask.scale(52/78,52/78);
  if(hero.wholePose && !still)balance(mask,hero,stride,body,f);
  mask.drawImage(f.art.img,f.x,f.y,f.w,f.h,-f.ax*k,-f.ay*k,f.w*k,f.h*k);
  mask.restore();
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
  if(hero.wholePose && !still) {
    ctx.save();
    balance(ctx,hero,stride,body,f);
  }
  if (!still) stance(ctx,f,k,hero,stop);
  if (hero.wholePose || still || hero.fallen!==undefined) {
    ctx.drawImage(f.art.img,f.x,f.y,f.w,f.h,-f.ax*k,-f.ay*k,f.w*k,f.h*k);
    if(hero.wholePose && !still)ctx.restore();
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
  const target=stop>.95 && hero.watch ? hero.watch : body;
  const delta=around.indexOf(target)-around.indexOf(body);
  // Keep the head within one painted angle of its collar. He cannot turn
  // his neck all the way round for an enemy behind him.
  const gaze=turn??next(around.indexOf(body)+Math.sign(delta>5?delta-10:delta< -5?delta+10:delta));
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
