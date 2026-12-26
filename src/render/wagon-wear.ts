import type { WagonCondition } from '../core/wagon-condition';
import { sprite } from '../engine/assets';
import { hash2, smoothstep } from './noise';
import { WAGON } from './registration';
import sweep from './wagon-turn.json';

type Brush = CanvasRenderingContext2D;
type Axles = readonly (readonly number[])[];
const front: Axles = [[146,201],[275,145]];
let spatter: HTMLCanvasElement | undefined;
let sill: HTMLCanvasElement | undefined;

// Paint in door coordinates so every fleck follows the same panel through
// the turn. The front and rear wheel centres are at 0 and 192 respectively.
function mudStrip() {
  const tile = document.createElement('canvas');
  tile.width = 224;
  tile.height = 80;
  const c = tile.getContext('2d')!;
  c.scale(2,2);
  const smear = c.createLinearGradient(0, 10, 0, 40);
  smear.addColorStop(0, '#58312000');
  smear.addColorStop(.7, '#5b3825a9');
  smear.addColorStop(1, '#38231ed9');
  c.fillStyle = smear;
  c.fillRect(0, 0, 112, 40);
  // A low wet band, ragged dry edge and a finer fan behind the front tyre.
  for (let i=0; i<435; i++) {
    const x = 1 + 110*hash2(i,1,71);
    const y = 39 - (34-.14*x) * hash2(i,2,71)**2;
    const r = .22 + (y/40)**2 * 3.2 * hash2(i,3,71);
    c.fillStyle = ['#442624c9','#ad7851b0','#784228e0','#543020ce','#cb976d88'][i%5]!;
    c.beginPath();
    c.ellipse(x,y,1.34*r,r*.83,-.45,0,Math.PI*2);
    c.fill();
  }
  const arches=c.createLinearGradient(0,0,112,0);
  arches.addColorStop(0,'transparent');
  arches.addColorStop(.13,'black');
  arches.addColorStop(.89,'black');
  arches.addColorStop(1,'transparent');
  c.globalCompositeOperation='destination-in';
  c.fillStyle=arches;
  c.fillRect(0,0,112,40);
  return tile;
}

function dent(c: Brush, x:number, y:number, strength:number) {
  if (strength<=0) return;
  c.save();
  c.translate(x,y);
  c.globalAlpha *= strength;
  const crease=c.createRadialGradient(0,0,1,0,0,11);
  crease.addColorStop(0,'#351a19a1');
  crease.addColorStop(.68,'#672d1d45');
  crease.addColorStop(1,'#602a1900');
  c.save();
  c.scale(1.7,.76);
  c.fillStyle=crease; c.fillRect(-12,-12,24,24);
  c.restore();
  c.lineCap='round';
  for (const [dy,ink] of [[1,'#ffe3a7'],[0,'#52261b']] as const) {
    c.strokeStyle=ink;
    c.lineWidth=dy ? .8 : 1.65;
    c.beginPath();
    c.moveTo(-17,dy+2); c.lineTo(-7,dy-.7); c.lineTo(-3,dy+.3);
    c.lineTo(1,dy-1); c.lineTo(17,dy-3); c.stroke();
    c.lineWidth=.76;
    c.beginPath(); c.moveTo(-5,dy+3.1); c.lineTo(9,dy+1.6); c.stroke();
  }
  c.restore();
}

function side(c: Brush, hubs: Axles, condition: WagonCondition, reversed: boolean, bottom: number) {
  const {mud, scratches}=condition;
  if ((!mud && !scratches) || hubs.length<2) return;
  const [x,y]=hubs[reversed ? 1 : 0]! as [number,number];
  const [u,v]=hubs[reversed ? 0 : 1]! as [number,number];
  const visible=smoothstep(42,91,Math.abs(u-x));
  if (!visible) return;
  c.save();
  c.transform((u-x)/192,(v-y)/192,0,1,x,y+bottom);
  c.globalAlpha*=visible;
  if (mud) {
    spatter ??= mudStrip();
    c.save();
    c.globalAlpha*=Math.sqrt(mud);
    c.drawImage(spatter,44,-40,104,40);
    c.restore();
  }
  dent(c,121,-22,smoothstep(0,.15,scratches));
  dent(c,64,-17,smoothstep(.19,.42,scratches));
  dent(c,90,-32,smoothstep(.46,1,scratches));
  c.restore();
}

export function runningWear(c: Brush, frame: number, condition?: WagonCondition) {
  if (condition) side(c,sweep.hubs[frame]!,condition,sweep.angles[frame]!>0,3);
}

export function parkedWear(c: Brush, condition: WagonCondition, rear: boolean, ferry=false) {
  c.save();
  if (ferry) { c.translate(WAGON.w,0); c.scale(-1,1); }
  side(c,rear ? WAGON.rearHubs : front,condition,rear,rear ? 4 : 3);
  c.restore();
}

// At the door, only the parts of the sill not hidden by Hugo or the
// moving door can show through. Never composite on the scenery itself.
export function boardingWear(c:Brush, condition:WagonCondition, index:number) {
  const cover=sprite('wagon_sill');
  if (!cover || (!condition.mud && !condition.scratches)) return;
  const w=192, h=144;
  if (!sill) {
    sill=document.createElement('canvas');
    sill.width=w; sill.height=h;
  }
  const layer=sill.getContext('2d')!;
  layer.clearRect(0,0,w,h);
  layer.save();
  layer.transform(1.5,0,0,1.5,15-240,18-172);
  side(layer,front,condition,false,3);
  layer.restore();
  layer.save();
  layer.globalCompositeOperation='destination-in';
  layer.drawImage(cover.img,index%6*w,Math.floor(index/6)*h,w,h,0,0,w,h);
  layer.restore();
  c.drawImage(sill,240,172);
}

// A wet tread goes dark with an edge of reflected sky. The hub remains
// dry and turns independently. The same highlight follows the ferry camera.
export function wetTyres(c:Brush, hubs:Axles, wet:number) {
  if (!wet) return;
  c.save();
  c.globalAlpha*=wet;
  for (const hub of hubs) {
    const [x,y,rx,ry,m]=hub as [number,number,number,number,number];
    c.save();
    c.transform(rx,rx*m,0,ry,x,y);
    c.lineWidth=.42; c.strokeStyle='#101921bf';
    c.beginPath(); c.arc(0,0,1.33,.1,3.04); c.stroke();
    c.lineWidth=.082; c.strokeStyle='#bde0ece6';
    c.beginPath(); c.arc(0,0,1.46,.48,1.34); c.stroke();
    c.lineWidth=.043;
    c.beginPath(); c.arc(0,0,1.42,1.68,2.4); c.stroke();
    c.restore();
  }
  c.restore();
}
