import type { Approach } from '../core/journey';
import { sprite } from '../engine/assets';
import { drawDepartingCar, drawLowBeams, wagonTurn } from './car-departure';
import sweep from './wagon-turn.json';
import { hash2, smoothstep } from './noise';
import { TW } from './projection';
import { WAGON } from './registration';
import { callerPainting } from './road-paint';
import { wagonContact } from './yard-contacts';

type Brush = CanvasRenderingContext2D;
const PERIOD = 2048;
// Cover the uphill corner at full pan, including a margin for filtering.
const HALF_HEIGHT = 848;
const SLOPE = sweep.slope;
const PX_PER_METRE = 34;
const HEIGHT = 226;
const PX_PER_TILE = TW / 2 * HEIGHT / WAGON.yardHeight;
let surface: CanvasPattern | null = null;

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
function plant(c:Brush,key:string,x:number,y:number,h:number,flip:boolean) {
  const art=sprite(key);
  if (!art) return;
  const w=h*art.w/art.h;
  c.save();
  c.translate(x,y);
  c.scale(flip?-1:1,1);
  c.fillStyle='#25120c54'; c.beginPath(); c.ellipse(0,0,w*.37,h*.07,0,0,Math.PI*2); c.fill();
  c.drawImage(art.img,-w/2,-h*.96,w,h);
  c.restore();
}

function verge(c:Brush,offset:number,sign:number,seed:number,cx:number,cy:number) {
  for (let row=0;row<3;row++) {
    const step=row===0 ? 230 : 111;
    for(let i=Math.floor((offset-330)/step);i*step<offset+1540;i++) {
      const rand=(n:number)=>hash2(i,n+row*8,seed+sign);
      const x=i*step-offset+rand(1)*75;
      const y=cy+(cx-x)*SLOPE+sign*(178+(row===0 ? 238 : row===1 ? 64 : 0)+rand(2)*67);
      if (row===0 && (sign<0 || rand(6)>.38)) {
        const h=(sign===1 ? 224 : 320)+rand(4)*(sign===1 ? 67 : 152);
        plant(c,trees[Math.floor(rand(5)*4)]!,x,y,h,rand(3)>.5);
      } else if (row===1 || rand(4)>.58) {
        const rock=rand(7)>.72;
        plant(c,rock?'obj_props2_rock':'obj_props2_bush',x,y,(rock?35:66)*(.65+rand(3)),rand(5)>.5);
      }
    }
  }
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

export function countryRoad(c:Brush, seed:number, metres:number, speed:number, remaining:number,
  outbound:boolean, approach:Approach|undefined, time:number, dusk:number, oneArm:boolean) {
  const turn=wagonTurn(oneArm);
  if (!turn) return false;
  surface ??= c.createPattern(roadSurface(),'repeat');
  if (!surface) return false;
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
  surface.setTransform(new DOMMatrix().translate(-(offset%PERIOD),-HALF_HEIGHT));
  c.fillStyle=surface;
  c.fillRect(0,-HALF_HEIGHT,1280,2*HALF_HEIGHT);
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
  }
  c.restore();
  c.save();
  if (outbound) { c.translate(1280,0); c.scale(-1,1); }
  // Standing paintings stay upright, only their ground contact is projected.
  const row = (sign:number) => verge(c,offset,sign,seed,cx,cy);
  row(-1);
  const x = cx-231-remaining*PX_PER_METRE;
  if (approach && x>-300) stop(c,approach,x,cy+(cx-x)*SLOPE,time);
  for(let i=0;i<13 && speed>0;i++) {
    const life=(time*1.35+i/13)%1;
    c.fillStyle='rgba(232,185,119,'+(.105*(1-life)*speed/9.6)+')';
    c.beginPath(); c.ellipse(cx+110+170*life,cy-38-137*life+(i%3)*15,21+43*life,12+32*life,-.25,0,Math.PI*2); c.fill();
  }
  // Undo the scenery flip and draw the opposing angle of the same model.
  // The replacement door and Hugo stay on the driver's side.
  c.save();
  if (outbound) { c.translate(2*cx,0); c.scale(-1,1); }
  drawDepartingCar(c,{kind:'driving',position:{x:0,y:0},turn,yaw,oneArm,steer:0,distance:travel/PX_PER_TILE,
    brake:1-smoothstep(7.5,9.5,speed), pitch:0,shake:.38*Math.sin(metres*2.7)*smoothstep(0,4,speed),headlights},
    {x:cx,y:cy},HEIGHT);
  c.restore();
  row(1);
  const shade=c.createRadialGradient(cx,cy,147,cx,cy,760);
  shade.addColorStop(0,'#fff2c405');shade.addColorStop(1,'#210e0696');c.fillStyle=shade;c.fillRect(0,0,1280,720);
  c.restore();
  return true;
}
