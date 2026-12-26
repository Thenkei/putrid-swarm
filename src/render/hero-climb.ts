import {sprite} from '../engine/assets';
import type {ApproachingHero} from './hero-approach';
import {smoothstep} from './noise';
import {GRIP, RAIL_HEIGHT, TOUCHDOWN, railSink} from './rail-load';
import {depthOf, world, type Point, type View} from './projection';
import {castSilhouette, SHADOW_RGB} from './shadows';
import atlas from './hero-climb.json';

// Exposures are fractions of the crossing. The hand touches at .16, the
// pelvis takes the weight at .48, the leading boot comes down at .82.
const both = [0,.054,.11,GRIP,.235,.312,.382,.445,.518,.58,.64,.706,.773,TOUCHDOWN,.891,.954];
const single = [0,.051,.108,GRIP,.259,.327,.389,.428,.54,.595,.653,.712,.772,TOUCHDOWN,.906,.964];

// Palm against the top of the wood, in atlas pixels starting with cel 3.
// In the third row the right arm passes behind his knee, which takes over
// the load as he turns. The empty sleeve never bears weight.
const palms = [
  [[178,233],[122,168],[120,161],[74,181],[82,160],[70,164]],
  [[178,231],[122,168],[116,163],[74,180],[82,163],[70,165]],
  [[231,213],[205,162],[216,156]],
] as const;

// Crown path in unzoomed pixels relative to the centre of the fence. The
// crouch, rise and compression come from the full drawings at one scale.
const keys = [
  [0,-27,-92], [.055,-24,-90], [.112,-17,-81], [.16,-10,-71], [.224,-8,-70],
  [.26,-4,-63], [.32,0,-63], [.395,6,-62], [.48,10,-64], [.555,13,-67],
  [.64,18,-69], [.705,25,-65], [.77,34,-59], [.82,40,-53],
  [.865,41,-43], [.913,41,-51], [.965,37,-60], [1,36,-61],
] as const;

export function climbDrawing(hero:ApproachingHero) {
  const c=hero.climb;
  const art=c && sprite('hero_climb');
  if(!art || !c)return;
  const {fence,from,to,progress:t}=c;
  const sign=hero.left ? -1 : 1;
  const variant=hero.shot.oneArmed ? (hero.left?2:1) : 0;
  const times=variant?single:both;
  let cel=0;
  while(cel+1<times.length && t+1e-8>=times[cel+1]!)cel++;
  const [hair,top,bottom]=atlas.crowns[variant]![cel]! as [number,number,number];
  const k=78/atlas.heights[variant]!;
  const ground=world(0,hero.position.x-fence.x-.5,hero.position.y-fence.y-.5);
  let i=1;
  while(i<keys.length-1 && t>keys[i]![0])i++;
  const [a,x0,y0]=keys[i-1]!, [b,x1,y1]=keys[i]!;
  const u=(t-a)/(b-a);
  const rear=to.x+to.y<from.x+from.y;
  const settle=variant===2 ? 5 : 0;
  const x=x0+(x1-x0)*u-settle*(1-smoothstep(0,.14,t)+smoothstep(.885,.975,t));
  const y=y0+(y1-y0)*u;
  // When moving away from the camera the elevation of both ends is
  // reversed. At the top of the rail both directions meet the same seat.
  const reverse=rear ? 32*(1-smoothstep(.02,.31,t)-smoothstep(.48,.75,t)) : 0;
  const palm=palms[variant][cel-3];
  const pixel=k*atlas.sourceWidth/atlas.w;
  // The farther palm lands high on the far side of the sloping rail.
  const handX=variant===2 ? 8 : -15;
  const slope=fence.facing===2 || fence.facing===3 ? 0 : (fence.facing===1 ? -.5 : .5)*sign;
  const railY=-RAIL_HEIGHT+slope*handX;
  const sink=railSink(t);
  let dx=x-ground.x*sign-hair*k;
  // Follow the crown over the rail, then register the sole of the same
  // boot all the way through compression. Never let it sink into the yard.
  const planted=-bottom*k;
  const free=y+reverse-ground.y-top*k+sink;
  let dy=cel<3 ? planted : cel<9 ? free : planted-1.7*(1-smoothstep(.64,TOUCHDOWN,t));
  if(palm) {
    // Both halves of the clipped drawing, and the cast, use this same
    // registration. The whole figure follows the spring under his hand.
    dx=handX-ground.x*sign-palm[0]*pixel;
    dy=railY+sink-ground.y-palm[1]*pixel;
  } else if(cel===13 || cel===14) {
    // The low and rising paintings share the leading boot. Rock over
    // that sole before lifting the back heel to stand.
    const sole=cel===13 ? 102 : 105;
    dx=-10-sole*pixel;
  }
  const {w,h,columns,sourceWidth}=atlas;
  const sx=cel%columns*w, sy=(2*variant+Math.floor(cel/columns))*h;
  const land=(t-TOUCHDOWN)/(1-TOUCHDOWN);
  const tilt=land>0 ? .045*Math.sin(2*Math.PI*land)*Math.exp(-2.4*land) : 0;
  return {art,cel,sign,dx,dy,k,sx,sy,width:sourceWidth*k,height:sourceWidth*k*h/w, rear,tilt,palm};
}

type Drawing=NonNullable<ReturnType<typeof climbDrawing>>;
type Layer='leading'|'trailing';
// In source pixels. The raised boot ends above the supporting shin on
// the first drawing. The other three have a gap between the legs.
const legSplit: Readonly<Partial<Record<number, number>>> = {4:135, 5:185, 6:190, 7:190};

export function drawClimb(ctx:CanvasRenderingContext2D, pose:Drawing, foot:Point, zoom:number,layer?:Layer) {
  const {art,sign,dx,dy,k,sx,sy,width,height,cel}=pose;
  ctx.save();
  ctx.translate(foot.x,foot.y);
  ctx.scale(sign*zoom,zoom);
  if(pose.tilt) {
    ctx.translate(-10,0);
    ctx.rotate(pose.tilt);
    ctx.translate(10,0);
  }
  if(layer) {
    // Split only the silhouette that straddles the wood. Both halves sample
    // the same pixels at exactly the same position, including on the turn.
    // Both clips must meet on a device pixel boundary. Two half-covered
    // pixels composited over each other leave a translucent hairline.
    const m=ctx.getTransform();
    const align=(v:number,scale:number,offset:number)=>(Math.round(v*scale+offset)-offset)/scale;
    const px=(v:number)=>align(dx+v*k,m.a,m.e);
    const py=(v:number)=>align(dy+v*k,m.d,m.f);
    const split=legSplit[cel] ?? atlas.sourceWidth;
    ctx.beginPath();
    if(layer==='trailing') {
      ctx.rect(dx-1,dy-1,width+2,height+2);
      // The unweighted heel behind the boards cannot peek below them.
      if(cel===7 && !pose.rear)ctx.rect(dx-1,py(295),px(split)-(dx-1),dy+height+1-py(295));
    }
    if(pose.palm && !pose.rear) {
      // The near hand wraps over the top of the post. Stop at the leg
      // clip so the even-odd rule never cuts the fingers out twice.
      const [x,y]=pose.palm, scale=atlas.sourceWidth/atlas.w;
      const left=px((x-21)*scale), right=px(Math.min(split,(x+25)*scale));
      const top=py((y-12)*scale);
      if(right>left)ctx.rect(left,top,right-left,py((y+7)*scale)-top);
    }
    if(cel!==3)ctx.rect(px(split),py(135),px(atlas.sourceWidth)-px(split),py(cel===4?260:376)-py(135));
    ctx.clip('evenodd');
  }
  ctx.drawImage(art.img,sx,sy,atlas.w,atlas.h,dx,dy,width,height);
  ctx.restore();
}

/** Place the leading boot on the other side of the actual fence painting
 * while the trailing boot is still on the take-off side. */
export function queueClimb(queue:{depth:number;draw():void}[], ctx:CanvasRenderingContext2D,
  pose:Drawing, hero:ApproachingHero, foot:Point, view:View, railDepth:number) {
  const {x,y}=hero.position;
  const ground=depthOf(view.rot,x,y);
  const side=pose.rear?-1:1;
  const add=(dir:number,layer?:Layer)=>{
    const depth=dir>0 ? Math.max(railDepth+.01,ground) : Math.min(railDepth-.01,ground);
    queue.push({depth,draw:()=>drawClimb(ctx,pose,foot,view.zoom,layer)});
  };
  if(legSplit[pose.cel] !== undefined || (pose.cel===3 && !pose.rear)) {
    add(side,'leading');
    add(-side,'trailing');
  } else add(pose.cel<4?-side:side);
}

let outline:HTMLCanvasElement|undefined;
export function castClimb(ctx:CanvasRenderingContext2D,pose:Drawing,foot:Point,zoom:number,sun:Point & {strength:number}) {
  if(!outline) {
    outline=document.createElement('canvas');
    outline.width=80;outline.height=112;
  }
  const mask=outline.getContext('2d');
  if(!mask)return;
  mask.clearRect(0,0,80,112);
  drawClimb(mask,pose,{x:40,y:104},1);
  mask.globalCompositeOperation='source-in';
  mask.fillStyle='rgb('+SHADOW_RGB+')';
  mask.fillRect(0,0,80,112);
  mask.globalCompositeOperation='source-over';
  castSilhouette(ctx,outline,foot.x,foot.y,112*zoom,false,.26*sun.strength,sun,[.5,104/112]);
}
