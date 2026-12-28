import type { WagonCondition } from '../core/wagon-condition';
import { beamDust, drawRoadWake, ROAD_PX_PER_METRE as PX_PER_METRE } from './wagon-wake';
import type { Approach } from '../core/journey';
import { sprite } from '../engine/assets';
import { drawDepartingCar, drawLowBeams, wagonTurn } from './car-departure';
import sweep from './wagon-turn.json';
import { hash2, smoothstep } from './noise';
import { TW } from './projection';
import { WAGON } from './registration';
import { callerPainting } from './road-paint';
import { wagonContact } from './yard-contacts';
import { contactShadow } from './shadows';
import { yardSun } from './sky';
import { windAt } from './wind';
import { calmMotion } from './lighting';

type Brush = CanvasRenderingContext2D;
const PERIOD = 2048;
// Cover the uphill corner at full pan, including a margin for filtering.
const HALF_HEIGHT = 848;
const SLOPE = sweep.slope;
const HEIGHT = 226;
const PX_PER_TILE = TW / 2 * HEIGHT / WAGON.yardHeight;
const VIEW_WIDTH = 1280;
let surface: HTMLCanvasElement | null = null;

/**
 * One period of the road and the start of the next, so that any view of it is a single copy. As a repeating pattern,
 * a picture this large was read back from the graphics card and sent again on every frame of the drive.
 */
export function prepareRoad(): HTMLCanvasElement {
  if (surface) return surface;
  const tile = roadSurface();
  surface = document.createElement('canvas');
  // One more column than the view: the last one is filtered with its neighbour.
  surface.width = PERIOD + VIEW_WIDTH + 1;
  surface.height = tile.height;
  const c = surface.getContext('2d')!;
  c.drawImage(tile, 0, 0);
  c.drawImage(tile, PERIOD, 0);
  return surface;
}

// Paint in coordinates along and across the road. Opposite ends of the strip
// share the same verge and wheel ruts. The whole ground moves as one plane.
function roadSurface() {
  const tile = document.createElement('canvas');
  tile.width=PERIOD;
  tile.height=2*HALF_HEIGHT;
  const c=tile.getContext('2d')!;
  c.translate(0,tile.height/2);
  function texture(name:string, fallback:string) {
    const art = sprite('tex_ground_'+name);
    const pattern = art && c.createPattern(art.img,'repeat');
    if (pattern && art) pattern.setTransform(new DOMMatrix().scale(512/art.w,360/art.h));
    return pattern ?? fallback;
  }
  c.fillStyle=texture('forest','#544328');
  c.fillRect(0,-HALF_HEIGHT,PERIOD,tile.height);
  c.fillStyle=texture('grass','#83713d');
  c.globalAlpha=.42;
  c.fillRect(0,-HALF_HEIGHT,PERIOD,tile.height);
  const trail=texture('path','#a57346');
  const gravel=texture('gravel','#756052');
  const strip = (width:number, opacity:number, paint: string|CanvasPattern) => {
    c.globalAlpha=opacity;
    c.beginPath();
    for(const sign of [-1,1]) for(let i=0;i<=128;i++) {
      const col=sign===-1?i:128-i;
      const rough=hash2(col%128,sign,73)*17+8*Math.sin(col*Math.PI/16);
      c.lineTo(col*16,sign*(width+rough));
    }
    c.fillStyle=paint;
    c.fill();
  };
  strip(151,.6,gravel);
  strip(132,.97,trail);
  strip(130,.34,gravel);
  c.globalAlpha=1;
  for (const y of [-55,55]) {
    const rut=c.createLinearGradient(0,y-33,0,y+33);
    rut.addColorStop(0,'#51321d00'); rut.addColorStop(.52,'#4227175c'); rut.addColorStop(1,'#60351d00');
    c.fillStyle=rut; c.fillRect(0,y-33,PERIOD,66);
  }
  for (let i=0;i<6200;i++) {
    const x=hash2(i,1,77)*PERIOD;
    const y=(hash2(i,2,86)>.5?1:-1)*(107+180*hash2(i,2,77)**.7);
    c.fillStyle=['#7b321bb5','#b8541da8','#ebb24cb8','#301c17a8','#a2944e96'][i%5]!;
    c.beginPath(); c.ellipse(x,y,1+hash2(i,3,77)*6,2,hash2(i,5,77)*2-1,0,Math.PI*2); c.fill();
  }
  return tile;
}

const trees=['forest_stands_beech','forest_stands_birch','forest_stands_oak','forest_stands_firpair'];
function plant(c:Brush,key:string,x:number,y:number,h:number,flip:boolean,bend=0) {
  const art=sprite(key);
  if (!art) return;
  const w=h*art.w/art.h;
  c.save();
  c.translate(x,y);
  contactShadow(c,0,0,w*.46,h*.095,.66);
  c.transform(flip?-1:1,0,-bend,1,0,0);
  c.drawImage(art.img,-w*(art.footX??.5),-h*(art.footY??.96),w,h);
  c.restore();
}

interface Stand {
  key: string; x: number; y: number; h: number; flip: boolean; bend: number; sign: number;
}

// Keep the trees just off screen too. Their shadows can cross the road
// before the trunk comes into view. The wind travels in road coordinates.
export function roadsideTrees(offset:number,seed:number,cx:number,cy:number,time:number) {
  const stands: Stand[] = [];
  for (const sign of [-1,1]) {
    for(let i=Math.floor((offset-940)/230);i*230<offset+2220;i++) {
      const rand=(n:number)=>hash2(i,n,seed+sign);
      if(sign>0 && rand(6)<=.38) continue;
      const along=i*230+rand(1)*75, across=sign*(416+rand(2)*67);
      const x=along-offset, y=cy+(cx-x)*SLOPE+across;
      const h=(sign===1 ? 224 : 320)+rand(4)*(sign===1 ? 67 : 152);
      const bend=.025*windAt(time,along/PX_PER_TILE,across/PX_PER_TILE,rand(7),0);
      stands.push({key:trees[Math.floor(rand(5)*4)]!,x,y,h,flip:rand(3)>.5,bend,sign});
    }
  }
  return stands;
}

function verge(c:Brush,stands:Stand[],offset:number,sign:number,seed:number,cx:number,cy:number,time:number,speed:number) {
  const drawTrees=()=>{
    for (const tree of stands) {
      if (tree.sign === sign && tree.x > -330 && tree.x < 1610) {
        plant(c,tree.key,tree.x,tree.y,tree.h,tree.flip,tree.bend);
      }
    }
  };
  // The near trees pass in front of the stones and bushes at the road edge.
  if(sign<0) drawTrees();
  const wake=calmMotion()?0:smoothstep(0,9,speed);
  for (const row of sign<0 ? [1,2] : [2,1]) {
    const step=111;
    for(let i=Math.floor((offset-330)/step);i*step<offset+1540;i++) {
      const rand=(n:number)=>hash2(i,n+row*8,seed+sign);
      if (row===2 && rand(4)<=.58) continue;
      const along=i*step+rand(1)*75, across=sign*(178+(row===1?64:0)+rand(2)*67);
      const x=along-offset, y=cy+(cx-x)*SLOPE+across;
      const rock=rand(7)>.72;
      const gust=rock?0:.065*windAt(time,along/PX_PER_TILE,across/PX_PER_TILE,rand(8),0);
      // Stems on the lip of the verge bow in the slipstream and spring back.
      const t=(x-cx+115)/320;
      const push=!rock && row===2 && t>0 && t<1 ? -.23*wake*Math.sin(6.28*t)*(1-t) : 0;
      plant(c,rock?'obj_props2_rock':'obj_props2_bush',x,y,(rock?35:66)*(.65+rand(3)),rand(5)>.5,gust+push);
    }
  }
  if(sign>0) drawTrees();
}

function stop(c:Brush,kind:Approach,x:number,y:number,t:number) {
  if (kind==='herd') {
    for(let i=0;i<3;i++) plant(c,'en_deer_front_a',x-46+i*65,y-120+i*75,126-i*8,false);
    return;
  }
  if (kind==='ambush') {
    plant(c,'por_group_committee',x,y-60,143,false);
    c.save(); c.translate(x,y-82); c.rotate(.58);
    c.fillStyle='#452e1e'; c.fillRect(-145,-12,290,24);
    for(let i=0;i<5;i++){ c.fillStyle='#e2b76e'; c.fillRect(-134+i*58,-9,29,18); }
    c.restore(); return;
  }
  c.save();
  c.translate(x,y-108);
  c.fillStyle='#24170978'; c.beginPath(); c.ellipse(0,0,36,10,-.1,0,Math.PI*2); c.fill();
  c.scale(.44,.44); c.translate(-110,-400);
  const mail=kind==='mail';
  c.save(); c.translate(77,114); c.rotate(-.8+.28*Math.sin(t*5));
  c.lineCap='round'; c.lineWidth=28; c.strokeStyle=mail?'#554f49':'#aa5225';
  c.beginPath(); c.moveTo(0,0); c.lineTo(-8,-86); c.stroke();
  c.fillStyle='#be8554'; c.beginPath(); c.ellipse(-10,-103,12,21,0,0,Math.PI*2); c.fill();
  c.restore(); callerPainting(c,mail);
  c.restore();
}

// One soft silhouette per tree species. Use the actual stands and their gust
// phases for the broken shade moving across both the road and the roof.
const penumbra = new Map<string, HTMLCanvasElement>();
function crownMask(key:string) {
  const cached=penumbra.get(key);
  if(cached) return cached;
  const art=sprite(key);
  if(!art) return;
  const canvas=document.createElement('canvas');
  canvas.height=192;
  canvas.width=Math.round(canvas.height*art.w/art.h);
  const mask=canvas.getContext('2d')!;
  mask.filter='blur(2px)';
  mask.drawImage(art.img,0,0,canvas.width,canvas.height);
  mask.filter='none';
  mask.globalCompositeOperation='source-in';
  const fade=mask.createLinearGradient(0,0,0,canvas.height);
  fade.addColorStop(0,'#261e2d');
  fade.addColorStop(.56,'#261e2d');
  fade.addColorStop(.86,'#261e2d00');
  mask.fillStyle=fade;
  mask.fillRect(0,0,canvas.width,canvas.height);
  penumbra.set(key,canvas);
  return canvas;
}

function crowns(c:Brush,stands:Stand[],outbound:boolean,dusk:number,light:number) {
  const sun=yardSun(0,dusk);
  if(!sun.strength) return;
  for(const tree of stands) {
    const mask=crownMask(tree.key);
    if(!mask) continue;
    const {x,y,h,flip,bend,sign}=tree;
    const dx=((outbound?-sun.x:sun.x)*.79+bend)*h;
    const dy=(sun.y*.79-.37*sign)*h;
    const w=h*mask.width/mask.height;
    if(x+dx+w<0 || x+dx-w>1280) continue;
    c.save();
    c.globalAlpha *= .185*sun.strength*(1-.82*light);
    c.translate(x+dx,y+dy);
    c.transform(1,-SLOPE,.19,1,0,0);
    c.scale(flip?-1:1,1);
    c.drawImage(mask,-w*.61,-h*.43,w*1.22,h*.93);
    c.restore();
  }
}

// Front and rear axles encounter the same ruts in sequence. Attenuate
// motion at walking speed, then settle the nose as the brakes release.
export function roadSuspension(metres:number,speed:number,outbound:boolean) {
  const moving=smoothstep(0,4,speed);
  const road=(m:number)=>.5*Math.sin(1.38*m)+.29*Math.sin(2.74*m+.9)+.14*Math.sin(4.6*m);
  const front=road(metres), back=road(metres-1.9*PX_PER_TILE/PX_PER_METRE);
  const u=Math.min(1,Math.max(0,speed/9.6));
  const dip=4*u*(1-u);
  return {
    shake: moving*(front+back)*.57 + dip*.24,
    pitch: (outbound ? 1 : -1)*(.008*moving*(front-back)+.021*dip),
    brake: 1-smoothstep(9.1,9.59,speed),
  };
}

export function countryRoad(c:Brush, seed:number, metres:number, speed:number, remaining:number,
  outbound:boolean, approach:Approach|undefined, time:number, dusk:number, oneArm:boolean, condition?:WagonCondition) {
  const turn=wagonTurn(oneArm);
  if (!turn) return false;
  const road=prepareRoad();
  // Pan the ground, verge and wagon together. Anchor the pan at the stop
  // so the caller and the trees also match a reloaded conversation.
  const caller=outbound && (approach==='camper'||approach==='mail');
  const pan=caller ? 218*smoothstep(0,20,remaining) : 0;
  const cx=outbound ? (caller ? 866-pan : 648) : 663, cy=412;
  const travel=metres*PX_PER_METRE;
  const offset=(seed%311)*31-travel+pan;
  c.save();
  if (outbound) { c.translate(1280,0); c.scale(-1,1); }
  c.translate(0,cy+cx*SLOPE);
  // A single isometric transform fixes every tyre and verge to the same road.
  c.transform(1,-SLOPE,0,1,0,0);
  c.drawImage(road,(offset%PERIOD+PERIOD)%PERIOD,0,VIEW_WIDTH,road.height,0,-HALF_HEIGHT,VIEW_WIDTH,road.height);
  c.restore();
  // Project the same axles, cast shadow and low beams as at the gate.
  // The sun keeps its direction even when the scenery is mirrored.
  const yaw=outbound ? -Math.PI/2 : 0;
  const headlights=smoothstep(.62,.9,dusk);
  const sx=PX_PER_TILE, sy=sx*SLOPE;
  c.save();
  c.transform(sx,sy,-sx,sy,outbound ? 1280-cx : cx,cy);
  wagonContact(c,0,0,yaw,dusk);
  if (headlights>0) {
    c.rotate(yaw);
    drawLowBeams(c,headlights);
    const path=travel/PX_PER_TILE;
    beamDust(c,outbound?path:0,outbound?0:path,yaw,time,headlights*(1-.65*(condition?.wet??0)));
  }
  c.restore();
  c.save();
  if (outbound) { c.translate(1280,0); c.scale(-1,1); }
  // Standing paintings stay upright, only their ground contact is projected.
  const stands=roadsideTrees(offset,seed,cx,cy,time);
  const row = (sign:number) => verge(c,stands,offset,sign,seed,cx,cy,time,speed);
  row(-1);
  const x = cx-231-remaining*PX_PER_METRE;
  if (approach && x>-300) stop(c,approach,x,cy+(cx-x)*SLOPE,time);
  drawRoadWake(c,cx,cy,metres,speed,time,condition?.wet ?? 0,offset,PX_PER_TILE);
  // Undo the scenery flip and draw the opposing angle of the same model.
  // The replacement door and Hugo stay on the driver's side.
  c.save();
  if (outbound) { c.translate(2*cx,0); c.scale(-1,1); }
  drawDepartingCar(c,{kind:'driving',position:{x:0,y:0},turn,yaw,oneArm,steer:0,distance:travel/PX_PER_TILE,
    ...roadSuspension(metres,speed,outbound),headlights},
    {x:cx,y:cy},HEIGHT,condition);
  c.restore();
  crowns(c,stands,outbound,dusk,headlights);
  row(1);
  const shade=c.createRadialGradient(cx,cy,147,cx,cy,760);
  shade.addColorStop(0,'#fff2c405');shade.addColorStop(1,'#210e0696');c.fillStyle=shade;c.fillRect(0,0,1280,720);
  c.restore();
  return true;
}
