import type { WagonCondition } from '../core/wagon-condition';
import { beamDust, drawRoadWake, ROAD_PX_PER_METRE as PX_PER_METRE } from './wagon-wake';
import type { Approach } from '../core/journey';
import { sprite, type Sprite } from '../engine/assets';
import { drawDepartingCar, drawLowBeams, wagonFrame, wagonTurn } from './car-departure';
import sweep from './wagon-turn.json';
import { hash2, smoothstep } from './noise';
import { TW, type View } from './projection';
import { WAGON } from './registration';
import { roadMeeting, type RoadMeeting } from './roadside-people';
import { wagonContact } from './yard-contacts';
import { contactShadow } from './shadows';
import { yardSun } from './sky';
import { windAt } from './wind';
import { calmMotion } from './lighting';
import { HOME, type Country, type Paint } from './road-country';
import { glintsOn, paintWall, paintWater, WALL_HEIGHT, type RoadLine } from './road-dressing';

type Brush = CanvasRenderingContext2D;
const PERIOD = 2048;
// Cover the uphill corner at full pan, including a margin for filtering.
const HALF_HEIGHT = 848;
const SLOPE = sweep.slope;
const HEIGHT = 226;
const PX_PER_TILE = TW / 2 * HEIGHT / WAGON.yardHeight;
const VIEW_WIDTH = 1280;
/** The road as a view of the ground, for the light and the mist laid over it, and what a metre of it comes to there. */
export const ROAD_VIEW: View = { rot: 0, zoom: HEIGHT / WAGON.yardHeight, cx: 0, cy: 0, x: 0, y: 0, w: VIEW_WIDTH, h: 720 };
export const CELLS_PER_METRE = PX_PER_METRE / PX_PER_TILE;
let surface: { readonly country: Country; readonly canvas: HTMLCanvasElement } | null = null;

function lineOf({ heading }: Country): RoadLine {
  const angle = heading * Math.PI / 180;
  const along = Math.sin(angle) * Math.SQRT2;
  return { fall: SLOPE / Math.tan(angle), along, across: 1 / along };
}

/** How far a road has swung from its line at a point along it, towards the near verge, and how fast it is leaving it. */
function swing({ bends: [once, twice] }: Country, along: number) {
  const turn = 2 * Math.PI / PERIOD, t = along * turn;
  return { off: once * Math.sin(t) + twice * Math.sin(2 * t + 1), rate: turn * (once * Math.cos(t) + 2 * twice * Math.cos(2 * t + 1)) };
}

/**
 * One period of the road and the start of the next, so that any view of it is a single copy. As a repeating pattern,
 * a picture this large was read back from the graphics card and sent again on every frame of the drive.
 * Only the road being driven is kept.
 */
export function prepareRoad(country = HOME): HTMLCanvasElement {
  if (surface?.country === country) return surface.canvas;
  const tile = roadSurface(country);
  const canvas = surface?.canvas ?? document.createElement('canvas');
  // One more column than the view: the last one is filtered with its neighbour.
  canvas.width = PERIOD + Math.ceil(VIEW_WIDTH / lineOf(country).along) + 1;
  canvas.height = tile.height;
  const c = canvas.getContext('2d')!;
  c.drawImage(tile, 0, 0);
  c.drawImage(tile, PERIOD, 0);
  surface = { country, canvas };
  return canvas;
}

/** One lay of a swatch on the road, in its pixels. */
const LAY = { w: 512, h: 360 } as const;

/**
 * The swatches do not repeat: side by side, every edge cuts leaves and stones in two. Each pair of edges dissolves into
 * another part of the same paint, taken off its own row (turned over the first time) so that it is not seen coming back.
 */
function seamlessLay(art: Sprite): HTMLCanvasElement {
  const { w, h } = LAY;
  const sheet = () => {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    return { canvas, c: canvas.getContext('2d')! };
  };
  const lay = sheet(), patch = sheet();
  lay.c.drawImage(art.img, 0, 0, w, h);
  for (const across of [true, false]) {
    const dx = across ? 0 : w / 2, dy = across ? h / 2 : Math.round(h * .37);
    patch.c.globalCompositeOperation = 'source-over';
    patch.c.clearRect(0, 0, w, h);
    patch.c.save();
    if (across) { patch.c.translate(w, 0); patch.c.scale(-1, 1); }
    for (const x of dx ? [dx - w, dx] : [0]) for (const y of [dy - h, dy]) patch.c.drawImage(lay.canvas, x, y);
    patch.c.restore();
    // Whole at the edges, gone well before the middle, where the moved copy has its own cut.
    const fade = patch.c.createLinearGradient(0, 0, across ? 0 : w, across ? h : 0);
    for (const [at, alpha] of [[0, 1], [.05, 1], [.12, .5], [.19, 0], [.81, 0], [.88, .5], [.95, 1], [1, 1]] as const) {
      fade.addColorStop(at, `rgba(0,0,0,${alpha})`);
    }
    patch.c.globalCompositeOperation = 'destination-in';
    patch.c.fillStyle = fade;
    patch.c.fillRect(0, 0, w, h);
    lay.c.drawImage(patch.canvas, 0, 0);
  }
  return lay.canvas;
}

/** What the road is painted from: one of the four swatches of the yard, as it is or washed with another colour. */
const PAINTS: Readonly<Record<Paint, { swatch: string; wash?: readonly [grey: number, colour: string]; fallback: string }>> = {
  forest: { swatch: 'forest', fallback: '#544328' },
  grass: { swatch: 'grass', fallback: '#83713d' },
  path: { swatch: 'path', fallback: '#a57346' },
  gravel: { swatch: 'gravel', fallback: '#756052' },
  asphalt: { swatch: 'path', wash: [.9, '#d3c9c6'], fallback: '#8a8180' },
  mud: { swatch: 'path', wash: [.4, '#b39279'], fallback: '#6f5140' },
};

function tinted(lay: HTMLCanvasElement, [grey, colour]: readonly [number, string]) {
  const c = lay.getContext('2d')!;
  c.globalAlpha = grey;
  c.globalCompositeOperation = 'saturation';
  c.fillStyle = '#808080';
  c.fillRect(0, 0, lay.width, lay.height);
  c.globalAlpha = 1;
  c.globalCompositeOperation = 'multiply';
  c.fillStyle = colour;
  c.fillRect(0, 0, lay.width, lay.height);
}

// Paint in coordinates along and across the road. Opposite ends of the strip
// share the same verge and wheel ruts. The whole ground moves as one plane.
function roadSurface(country: Country) {
  const { ground } = country;
  const bend = (along: number) => swing(country, along).off;
  const tile = document.createElement('canvas');
  tile.width=PERIOD;
  tile.height=2*HALF_HEIGHT;
  const c=tile.getContext('2d')!;
  c.translate(0,tile.height/2);
  const mixed = new Map<Paint, string|CanvasPattern>();
  function texture(name:Paint) {
    const known = mixed.get(name);
    if (known) return known;
    const { swatch, wash, fallback } = PAINTS[name];
    const art = sprite('tex_ground_'+swatch);
    const lay = art && seamlessLay(art);
    if (lay && wash) tinted(lay, wash);
    const paint = (lay && c.createPattern(lay,'repeat')) ?? fallback;
    mixed.set(name, paint);
    return paint;
  }
  c.fillStyle=texture('forest');
  c.fillRect(0,-HALF_HEIGHT,PERIOD,tile.height);
  c.fillStyle=texture('grass');
  c.globalAlpha=ground.grass;
  c.fillRect(0,-HALF_HEIGHT,PERIOD,tile.height);
  for (const [paint,width,opacity] of ground.road) {
    c.globalAlpha=opacity;
    c.beginPath();
    for(const sign of [-1,1]) for(let i=0;i<=128;i++) {
      const col=sign===-1?i:128-i;
      const rough=hash2(col%128,sign,73)*17+8*Math.sin(col*Math.PI/16);
      c.lineTo(col*16,sign*(width+rough)+bend(col*16));
    }
    c.fillStyle=texture(paint);
    c.fill();
  }
  c.globalAlpha=1;
  if (ground.river) paintWater(c,PERIOD,ground.river,HALF_HEIGHT,bend,texture('gravel'),lineOf(country));
  // A straight road has its ruts in one stroke, a winding one in slices too short for a step to show.
  const slice = country.bends.some(Boolean) ? 4 : PERIOD;
  for (const y of [-55,55]) {
    const rut=c.createLinearGradient(0,y-33,0,y+33);
    rut.addColorStop(0,'#51321d00'); rut.addColorStop(.52,'#4227175c'); rut.addColorStop(1,'#60351d00');
    c.fillStyle=rut;
    for (let deep=ground.ruts;deep>0;deep--) {
      c.globalAlpha=Math.min(1,deep);
      for (let x=0;x<PERIOD;x+=slice) {
        c.save(); c.translate(0,slice<PERIOD?bend(x+slice/2):0); c.fillRect(x,y-33,slice,66); c.restore();
      }
    }
  }
  c.globalAlpha=1;
  const { litter } = ground;
  for (let i=0;i<litter.count;i++) {
    const x=hash2(i,1,77)*PERIOD;
    const y=(hash2(i,2,86)>.5?1:-1)*(litter.from+litter.reach*hash2(i,2,77)**.7)+bend(x);
    c.fillStyle=litter.colours[i%litter.colours.length]!;
    c.beginPath(); c.ellipse(x,y,1+hash2(i,3,77)*6,2,hash2(i,5,77)*2-1,0,Math.PI*2); c.fill();
  }
  for (const across of ground.walls ?? []) paintWall(c,PERIOD,across,bend);
  return tile;
}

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

export interface Stand {
  key: string; x: number; y: number; h: number; flip: boolean; bend: number; sign: number;
}

/** Where a point of the road is in the picture, when the wagon is at (cx, cy). */
function placeOn(country:Country,offset:number,cx:number,cy:number) {
  const line=lineOf(country);
  return (along:number,across:number) => {
    const x=cx+(along-offset-cx)*line.along;
    return {x,y:cy+(cx-x)*line.fall+(across+swing(country,along).off)*line.across};
  };
}

// Keep the trees just off screen too. Their shadows can cross the road
// before the trunk comes into view. The wind travels in road coordinates.
export function roadsideTrees(offset:number,seed:number,cx:number,cy:number,time:number,country=HOME) {
  const stands: Stand[] = [];
  const place = placeOn(country,offset,cx,cy);
  for (const sign of [-1,1]) {
    const {trees,step,gaps,from,depth,height,taller}=sign<0 ? country.far : country.near;
    for(let i=Math.floor((offset-940)/step);i*step<offset+2220;i++) {
      const rand=(n:number)=>hash2(i,n,seed+sign);
      if(gaps && rand(6)<=gaps) continue;
      const along=i*step+rand(1)*75, across=sign*(from+rand(2)*depth);
      const h=height+rand(4)*taller;
      const bend=.025*windAt(time,along/PX_PER_TILE,across/PX_PER_TILE,rand(7),0);
      stands.push({key:trees[Math.floor(rand(5)*trees.length)]!,...place(along,across),h,flip:rand(3)>.5,bend,sign});
    }
  }
  return stands;
}

/** Everything that stands on one side of the road, from the farthest to the nearest: a trunk hides what grows behind it. */
export function verge(country:Country,trees:readonly Stand[],offset:number,sign:number,seed:number,cx:number,cy:number,time:number,speed:number,remaining:number) {
  const place=placeOn(country,offset,cx,cy);
  const plantAt=(share:number)=>country.plants.find(p => (share-=p.share)<=0) ?? country.plants.at(-1)!;
  const stands=trees.filter(tree => tree.sign===sign);
  const wake=calmMotion()?0:smoothstep(0,9,speed);
  for (const row of [1,2]) {
    const step=111;
    for(let i=Math.floor((offset-330)/step);i*step<offset+1540;i++) {
      const rand=(n:number)=>hash2(i,n+row*8,seed+sign);
      if (row===2 && rand(4)<=.58) continue;
      const along=i*step+rand(1)*75, across=sign*(178+(row===1?64:0)+rand(2)*67);
      if (country.ground.walls?.some(foot => across<foot && across>foot-WALL_HEIGHT)) continue;
      const {x,y}=place(along,across);
      const {key,height,still}=plantAt(rand(7));
      const gust=still?0:.065*windAt(time,along/PX_PER_TILE,across/PX_PER_TILE,rand(8),0);
      // Stems on the lip of the verge bow in the slipstream and spring back.
      const t=(x-cx+115)/320;
      const push=!still && row===2 && t>0 && t<1 ? -.23*wake*Math.sin(6.28*t)*(1-t) : 0;
      stands.push({key,x,y,h:height*(.65+rand(3)),flip:rand(5)>.5,bend:gust+push,sign});
    }
  }
  for (const {key,ahead,across,height} of country.landmarks ?? []) {
    if (Math.sign(across)===sign) stands.push({key,...place(offset+cx-remaining*PX_PER_METRE-ahead,across),h:height,flip:false,bend:0,sign});
  }
  // They all go by together: which one is nearer never changes on the way.
  return stands.filter(({x}) => x>-330 && x<1610).sort((a,b) => a.y-b.y);
}

/** How far up the picture the edge of the far verge is from the middle of the road. */
const VERGE = 108;

function stop(c:Brush,kind:Approach,x:number,y:number,t:number,meeting:RoadMeeting) {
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
  // Everyone else waits on the near edge of the far verge.
  c.save();
  c.translate(x,y-VERGE);
  roadMeeting(c,kind,SLOPE,t,meeting);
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

function crowns(c:Brush,stands:Stand[],fall:number,outbound:boolean,dusk:number,light:number) {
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
    c.transform(1,-fall,.19,1,0,0);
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

// Nobody follows a wagon to the pixel. It comes up into the picture, gains a few metres and loses them again, and Hugo
// does not hold a ruler's line either. It goes by the road covered, which runs on while the radio is listened to, and has
// all died down where the wagon stops: a conversation taken up again, or the boot, finds everything in its place.
export function roadCamera(metres:number,remaining:number) {
  const free=smoothstep(0,24,remaining), t=metres/9.6;
  return {
    // Pixels ahead of its usual place, along the road.
    ahead: free*(32*Math.sin(.62*t-1.1)+14*Math.sin(1.31*t+.7)-190*(1-smoothstep(0,26,metres))),
    // Pixels across it, towards the near verge.
    lane: free*(6*Math.sin(.83*t+.5)+3.5*Math.sin(1.71*t+2)),
  };
}

export function countryRoad(c:Brush, seed:number, metres:number, speed:number, remaining:number,
  outbound:boolean, approach:Approach|undefined, time:number, dusk:number, oneArm:boolean, condition?:WagonCondition,
  meeting:RoadMeeting={left:0}, country=HOME) {
  const turn=wagonTurn(oneArm);
  if (!turn) return false;
  const road=prepareRoad(country);
  const line=lineOf(country);
  // Pan the ground, verge and wagon together. Anchor the pan at the stop
  // so the caller and the trees also match a reloaded conversation.
  const caller=outbound && (approach==='camper'||approach==='mail');
  const pan=caller ? 218*smoothstep(0,20,remaining) : 0;
  const {ahead,lane}=roadCamera(metres,remaining);
  const middle=outbound ? (caller ? 866-pan : 648) : 663;
  const cx=middle-ahead, cy=412+ahead*line.fall;
  const travel=metres*PX_PER_METRE;
  const offset=(seed%311)*31-travel+pan+ahead;
  c.save();
  if (outbound) { c.translate(1280,0); c.scale(-1,1); }
  c.translate(0,cy+cx*line.fall);
  // A single isometric transform fixes every tyre and verge to the same road.
  c.transform(1,-line.fall,0,1,0,0);
  const edge=offset+cx-cx/line.along;
  c.drawImage(road,(edge%PERIOD+PERIOD)%PERIOD,0,VIEW_WIDTH/line.along,road.height,
    0,-HALF_HEIGHT*line.across,VIEW_WIDTH,road.height*line.across);
  c.restore();
  c.save();
  if (outbound) { c.translate(1280,0); c.scale(-1,1); }
  const {river}=country.ground;
  if (river && !calmMotion()) glintsOn(c,river,offset-200,offset+1500,time,placeOn(country,offset,cx,cy));
  c.restore();
  // The wagon follows the bends: how far it has gone from the line of the road, and what it falls by for each pixel ahead.
  const here=swing(country,offset+cx);
  const carY=cy+(lane+here.off)*line.across;
  const fall=line.fall-here.rate*line.across/line.along;
  const heading=Math.atan2(SLOPE,fall);
  // Project the same axles, cast shadow and low beams as at the gate.
  // The sun keeps its direction even when the scenery is mirrored.
  const yaw=outbound ? -Math.PI/4-heading : 0;
  const headlights=smoothstep(.62,.9,dusk);
  const sx=PX_PER_TILE, sy=sx*SLOPE;
  c.save();
  c.transform(sx,sy,-sx,sy,outbound ? 1280-cx : cx,carY);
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
  const stands=roadsideTrees(offset,seed,cx,cy,time,country);
  const row = (sign:number) => {
    for (const {key,x,y,h,flip,bend} of verge(country,stands,offset,sign,seed,cx,cy,time,speed,remaining)) plant(c,key,x,y,h,flip,bend);
  };
  row(-1);
  const x = cx-231-remaining*PX_PER_METRE;
  if (approach && x>-700) stop(c,approach,x,cy+(cx-x)*SLOPE,time,meeting);
  c.save();
  // The wake is drawn for a road laid on the grid: lay it on this one, along the way the wagon is heading.
  c.translate(cx,carY);
  c.transform(line.along,line.across*SLOPE-fall*line.along,0,line.across,0,0);
  c.translate(-cx,-carY);
  drawRoadWake(c,cx,carY,metres,speed,time,Math.max(condition?.wet ?? 0,country.ground.damp ?? 0),offset,PX_PER_TILE);
  c.restore();
  // Undo the scenery flip and draw the opposing angle of the same model.
  // The replacement door and Hugo stay on the driver's side.
  c.save();
  if (outbound) {
    c.translate(2*cx,0); c.scale(-1,1);
    // Between two painted headings the nearest one is tilted by the little it is short of, so that no bend is taken in jerks.
    const painted=sweep.angles[wagonFrame(yaw)]!*Math.PI/180;
    c.translate(cx,carY);
    c.rotate(Math.atan(fall)-Math.atan(SLOPE/Math.tan(painted)));
    c.translate(-cx,-carY);
  }
  drawDepartingCar(c,{kind:'driving',position:{x:0,y:0},turn,yaw,oneArm,steer:0,distance:travel/PX_PER_TILE,
    ...roadSuspension(metres,speed,outbound),headlights},
    {x:cx,y:carY},HEIGHT,condition);
  c.restore();
  crowns(c,stands,line.fall,outbound,dusk,headlights);
  row(1);
  const shade=c.createRadialGradient(middle,412,147,middle,412,760);
  shade.addColorStop(0,'#fff2c405');shade.addColorStop(1,'#210e0696');c.fillStyle=shade;c.fillRect(0,0,1280,720);
  c.restore();
  return true;
}
