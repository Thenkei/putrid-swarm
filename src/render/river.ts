import type { landing, Passage } from '../core/escape';
import { sprite } from '../engine/assets';
import riverUrl from '../assets/escape-river.webp';
import { hash2, smoothstep as ease } from './noise';

type Brush = CanvasRenderingContext2D;
export type RiverView = ReturnType<typeof landing> | 'tracks';
const plates = { ferry: 0, chain: 1, skiff: 2, tracks: 3 };
let river: HTMLImageElement | undefined;

export function loadRiver() {
  if (river) return;
  river = new Image();
  river.src = riverUrl;
}

// Work in the painted coordinates of one 836 x 470 panel. Inset the source by
// two pixels so sampling never picks up a seam from its neighbour.
function backdrop(c: Brush, view: RiverView, time: number) {
  const panel = plates[view];
  if (!river?.naturalWidth) return;
  c.drawImage(river, 2 + (panel % 2) * 836, 2 + 471 * Math.floor(panel / 2), 832, 466, 0, 0, 836, 470);
  if (!time || view === 'tracks') return;
  // The highlights stay in the patches of running water, clear of the boat,
  // the lorry and the chain. The banks and the painted hull stay still.
  const pools = {
    ferry: [[661, 231, 141, 78], [7, 311, 54, 53]],
    chain: [[205, 231, 286, 21], [524, 238, 120, 26]],
    skiff: [[370, 245, 186, 58], [361, 322, 310, 29], [97, 370, 187, 10]],
  } as const;
  c.save();
  for (const [x,y,w,h] of pools[view]) {
    for (let i=0; i<24; i++) {
      const t = (time * (.31 + hash2(i,x,2)*.5) + hash2(i,y,3)) % 1;
      c.globalAlpha = .57 * Math.sin(Math.PI * t) ** 4;
      c.fillStyle = '#ffefc0';
      c.fillRect(x + w * hash2(i,y,8) + t * 9, y + h * hash2(x,i,7), 2 + 8 * Math.sin(Math.PI * t), 1.1);
    }
  }
  c.restore();
}

export function paintShore(c: Brush, view: RiverView, time: number) {
  // Leave the entire fork visible beside the log, particularly on short phones.
  const portrait = window.innerHeight >= window.innerWidth;
  const narrow = Math.min(window.innerWidth, window.innerHeight * 16/9) < 1161;
  const offset = portrait || view === 'skiff' ? 0 : view === 'tracks' && narrow ? 176 : narrow ? 130 : 91;
  c.save();
  c.fillStyle = '#20150e';
  c.fillRect(0,0,1280,720);
  c.scale(1280/836,720/470);
  c.translate(-offset,0);
  backdrop(c,view,time);
  c.restore();
}

// A rear three-quarter view of the same wagon as in the yard. Turn the hubs
// in the plane of the wheels and roll the suspension over the lip of the ramp.
function wagon(c: Brush, x: number, y: number, width: number, distance: number, ferry: boolean, brake: number) {
  const car = sprite('obj_car_back');
  if (!car) return;
  c.save();
  const scale = width/320;
  c.translate(x,y);
  c.scale(ferry ? -scale : scale, scale);
  c.translate(-160,-225);
  c.save();
  c.translate(149,160);
  c.transform(1,-.38,0,.42,0,0);
  const contact = c.createRadialGradient(0,0,58,0,0,180);
  contact.addColorStop(0, ferry ? '#160b05d6' : '#271a0fab');
  contact.addColorStop(.68,'#2816058f');
  contact.addColorStop(1,'#29181000');
  c.fillStyle=contact;
  c.fillRect(-182,-182,364,364);
  c.restore();
  const bounce = ferry ? Math.sin(distance * .046) * 4 * (1 - ease(260,340,distance))
    : 1.4 * Math.sin(distance*.08);
  c.translate(0,bounce);
  c.drawImage(car.img,0,0,320,225);
  for (const [axleX,axleY] of [[149,190],[280,119]] as const) {
    c.save();
    c.translate(axleX,axleY);
    c.transform(.59,-.34,0,1,0,0);
    c.rotate(distance/32);
    c.fillStyle = '#301c13da';
    for (let i=0; i<5; i++) {
      c.rotate(2*Math.PI/5);
      c.beginPath(); c.arc(12,0,2.4,0,Math.PI*2); c.fill();
    }
    c.restore();
  }
  if (brake) {
    c.globalCompositeOperation = 'screen';
    c.globalAlpha = brake;
    for (const [sx,sy] of [[9,159],[102,177]] as const) {
      const lamp = c.createRadialGradient(sx,sy,0,sx,sy,18);
      lamp.addColorStop(0,'#ffb554'); lamp.addColorStop(.35,'#ff3e10'); lamp.addColorStop(1,'#ff240000');
      c.fillStyle = lamp; c.fillRect(sx-18,sy-18,36,36);
    }
  }
  c.restore();
}

function wake(c: Brush, time: number, x: number, y: number, width: number) {
  c.save();
  for (const [dx,dy] of [[-.025,0],[.38,-.22]] as const) {
    const bottom = y+width*dy;
    const depth = ease(203,255,bottom)*(1-ease(341,396,bottom));
    if (!depth) continue;
    c.save();
    c.translate(x+width*dx,bottom);
    c.scale(width/220,width/220);
    c.fillStyle='#514232'; c.globalAlpha=.88*depth;
    c.beginPath(); c.ellipse(0,-2,31,9,-.08,0,Math.PI*2); c.fill();
    for(let i=0;i<34;i++) {
      const age = (time*2.7+hash2(i,41,2))%1;
      c.fillStyle=i%3?'#ffe9b9':'#b0a280';
      c.globalAlpha=depth*(1-age)*.92;
      c.fillRect(16-(20+hash2(i,22,6)*90)*age,
        -3-(5+hash2(i,37,8)*22)*4*age*(1-age)+age*23, 2+age*7, 2);
    }
    for (let i=0; i<5; i++) {
      const t = (time*1.35+i/5)%1;
      c.strokeStyle='#fae1aa'; c.lineWidth=1.6-t;
      c.globalAlpha=.71*depth*(1-t);
      c.beginPath(); c.ellipse(-9-t*39,-5+t*18,35+t*32,8+14*t,-.17,-1,2.15); c.stroke();
    }
    c.restore();
  }
  c.restore();
}

function shears(c: Brush, time: number) {
  const close = ease(.37,.91,time);
  c.save();
  c.translate(340,355 + 96*(1-ease(0,.35,time)));
  c.rotate(.25);
  c.lineJoin='round';
  for(const side of [-1,1]) {
    c.save();
    c.scale(side,1);
    c.rotate(.39*(1-close)+.055);
    c.strokeStyle='#25180e'; c.lineWidth=3;
    c.fillStyle='#9e3914'; c.fillRect(-6,35,12,175); c.strokeRect(-6,35,12,175);
    c.fillStyle='#ed9850'; c.fillRect(-4,39,2,170);
    c.fillStyle='#4b2618'; c.fillRect(3,41,2,169);
    for(let i=0;i<5;i++)c.fillRect(1,56+i*8,3,1.5);
    c.fillStyle='#35312b';
    const jaw=new Path2D('M0 49 L-8 39 L-12 5 L-7 -4 L-3 -4 L-3 9 L4 14 L7 39 Z');
    c.fill(jaw); c.stroke(jaw);
    c.fillStyle='#aba38c'; c.fillRect(-8,3,4,11);
    c.fillStyle='#5e5c4d'; c.fillRect(-6,18,4,21);
    c.fillStyle='#b59462'; c.beginPath(); c.arc(0,36,3.8,0,Math.PI*2); c.fill(); c.stroke();
    c.restore();
  }
  c.fillStyle='#958163'; c.beginPath(); c.arc(0,24,5,0,Math.PI*2); c.fill();
  c.restore();
}

export function paintPassage(c: Brush, move: Passage, t: number) {
  c.save();
  c.scale(1280/836,720/470);
  const cutting = move==='cut' && t < 1;
  const ferry = move==='cross';
  const elapsed=t-(move==='cut'?1:0);
  c.save();
  if (cutting) {
    // Close up on the shackle, then cut to the open water on impact.
    c.scale(1.7,1.7); c.translate(-95,-201);
    backdrop(c,'chain',t);
    shears(c,t);
  } else {
    if (move==='cut') {
      // Only a rescued ferryman rows out. Frame the unassisted ford
      // downstream of his boat, on the line between the gravel banks.
      c.scale(1.8,1.8); c.translate(-368,-185+101*ease(.24,2.95,elapsed));
    }
    backdrop(c, ferry?'ferry':'skiff',t);
    const u = ferry ? ease(0,2.95,elapsed) : ease(-.45,3.8,elapsed);
    // Project equal distances into successively smaller steps with depth.
    const z = 1/(1+(ferry?1:1.75)*u);
    const p = 1-(1-u)*z;
    const x = ferry ? 839-369*p : (move==='cut'?415:320) + (move==='cut'?242:337)*p;
    const y = ferry ? 547-198*p : 521-311*p;
    const w = (ferry?312:303)*z;
    wagon(c,x,y,w,u*635,ferry,ferry?ease(2.15,2.55,t):0);
    if (!ferry) wake(c,t,x,y,w);
  }
  c.restore();
  if (move==='cut') {
    c.fillStyle='rgba(16, 11, 6, '+(1-ease(0,.14,Math.abs(1-t)))+')';
    c.fillRect(0,0,836,470);
  }
  c.restore();
}
