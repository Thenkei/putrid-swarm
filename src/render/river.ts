import type { WagonCondition } from '../core/wagon-condition';
import type { landing, Passage } from '../core/escape';
import riverUrl from '../assets/escape-river.webp';
import { drawFilmWagon } from './escape-film';
import { hash2, smoothstep as ease } from './noise';
import { WAGON } from './registration';

type Brush = CanvasRenderingContext2D;
export type RiverView = ReturnType<typeof landing> | 'tracks';
const plates = { ferry: 0, chain: 1, skiff: 2, tracks: 3 };
let river: HTMLImageElement | undefined;

export function loadRiver() {
  if (river) return;
  river = new Image();
  river.src = riverUrl;
}

/** Resolves once the painting can be cut from. Without it the road along the river is painted all the same. */
export async function riverReady() {
  loadRiver();
  await river!.decode().catch(() => {});
}

/** The two stretches of open water, clear of the boat and the banks. */
const OPEN = [[490, 703, 330, 78], [630, 246, 200, 112]] as const;
let calm: HTMLCanvasElement | undefined;

/**
 * Calm water, for a river seen from the road above it: both stretches, one melting into the other, so that it comes back
 * on itself without a seam. From up there it no longer holds the trees of the far bank upside down but the morning sky:
 * the reflections are drawn out along the ripples, which stay, and the whole is washed with the grey of the open water.
 */
export function calmWater(): HTMLCanvasElement | undefined {
  if (calm || !river?.naturalWidth) return calm;
  const [w, h] = [512, 256];
  const sheet = () => Object.assign(document.createElement('canvas'), { width: w, height: h });
  const lay = sheet(), over = sheet();
  const c = lay.getContext('2d')!, o = over.getContext('2d')!;
  const painting = river;
  const pour = (into: Brush, [x, y, width, height]: typeof OPEN[number], dx: number, dy: number) =>
    into.drawImage(painting, x, y, width, height, dx, dy, w, h);
  pour(c, OPEN[0], 0, 0);
  // The second hides both pairs of edges of the first: whole along them, gone in the middle.
  for (const across of [true, false]) {
    const stretch = OPEN[across ? 1 : 0];
    o.globalCompositeOperation = 'copy';
    pour(o, stretch, across ? -w / 2 : 0, across ? 0 : -h / 2);
    o.globalCompositeOperation = 'source-over';
    pour(o, stretch, across ? w / 2 : 0, across ? 0 : h / 2);
    const fade = o.createLinearGradient(0, 0, across ? w : 0, across ? 0 : h);
    for (const [at, alpha] of [[0, 1], [.07, 1], [.24, 0], [.76, 0], [.93, 1], [1, 1]] as const) fade.addColorStop(at, `rgba(0,0,0,${alpha})`);
    o.globalCompositeOperation = 'destination-in';
    o.fillStyle = fade;
    o.fillRect(0, 0, w, h);
    c.drawImage(over, 0, 0);
  }
  o.globalCompositeOperation = 'copy';
  o.drawImage(lay, 0, 0);
  for (let i = 1; i < 6; i++) {
    c.globalAlpha = .86 / (i + 1);
    for (const x of [i * 13, i * 13 - w]) c.drawImage(over, x, 0);
  }
  for (const [mode, colour, much] of [['color', '#5a7177', .66], ['overlay', '#a3b3b0', .55]] as const) {
    c.globalAlpha = much;
    c.globalCompositeOperation = mode;
    c.fillStyle = colour;
    c.fillRect(0, 0, w, h);
  }
  return calm = lay;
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
  if (portrait) return;
  // Behind the log it goes into the dark before its own edge. That shade is laid here and not by the page: on the way to
  // the black the page thins out before the stage is dark, and the edge was seen through it.
  const shade = c.createLinearGradient(1280*.53,0,1280*.79,0);
  shade.addColorStop(0,'#21160e00');
  shade.addColorStop(1,'#21160efa');
  c.fillStyle = shade;
  c.fillRect(0,0,1280,720);
}

function wake(c: Brush, time: number, x: number, y: number, width: number) {
  c.save();
  // The foam begins at the two visible tyre contacts of the ford view.
  const scale = width/WAGON.w;
  for (const [tx,ty] of WAGON.rearContacts) {
    const bottom = y+(ty-WAGON.h)*scale;
    const depth = ease(203,255,bottom)*(1-ease(341,396,bottom));
    if (!depth) continue;
    c.save();
    c.translate(x+(tx-WAGON.w/2)*scale,bottom);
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

export interface CrossingWear { before: WagonCondition; after: WagonCondition }

export function paintPassage(c: Brush, move: Passage, t: number, oneArm = false, crossing?: CrossingWear) {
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
    const z = 1/(1+(ferry?1.2:1.75)*u);
    const p = 1-(1-u)*z;
    const x = ferry ? 839-382*p : (move==='cut'?415:320) + (move==='cut'?242:337)*p;
    // Up the ramp, then on over its hinge: she stops with her rear tyres on the deck, between the lorry and the wheelhouse.
    const y = ferry ? 547-198*p-28*p**4 : 521-311*p;
    const w = (ferry?312:303)*z;
    const distance = u*(ferry?700:635);
    const bounce = ferry ? Math.sin(distance*.046)*4*(1-ease(260,340,distance)) : 1.4*Math.sin(distance*.08);
    // The ramp covers 32 painted pixels per turn of one radian, equivalent to .30 tiles.
    const wash = ferry ? 0 : ease(.58,1.66,elapsed);
    const wagon = crossing && {
      ...crossing.before,
      mud: crossing.before.mud + wash*(crossing.after.mud-crossing.before.mud),
      wet: ferry ? crossing.before.wet : ease(.52,.84,elapsed),
    };
    drawFilmWagon(c,x,y,w,ferry?'ferry':'rear',distance*.30/32,bounce,ferry?ease(2.15,2.55,t):0,oneArm,wagon);
    if (!ferry) wake(c,t,x,y,w);
  }
  c.restore();
  if (move==='cut') {
    c.fillStyle='rgba(16, 11, 6, '+(1-ease(0,.14,Math.abs(1-t)))+')';
    c.fillRect(0,0,836,470);
  }
  c.restore();
}
