import type { WagonCondition } from '../core/wagon-condition';
import { parkedWear, wetTyres } from './wagon-wear';
import valleyUrl from '../assets/escape-valley.webp';
import peopleUrl from '../assets/escape-passengers.webp';
import { BUS_RIDERS, type EscapeEnding, type Route } from '../core/escape';
import { sprite } from '../engine/assets';
import { drawDepartingCar, drawRearWheels, wagonTurn } from './car-departure';
import { TH, TW } from './projection';
import { WAGON } from './registration';
import { wagonContact } from './yard-contacts';
import { contactShadow } from './shadows';
import { drawMobStride } from './infected';
import { smoothstep as ease, clamp01, hash2 } from './noise';

type Ctx = CanvasRenderingContext2D;
export type Shot = EscapeEnding | 'farewell' | 'forest' | 'ridge';
export const seconds: Record<Shot, number> = {
  farewell: 4.5, forest: 0, ridge: 3.8, cold: 5.3, bus: 8, survivors: 6, detour: 5.6, sunday: 6,
};

function image(url: string) {
  const img = new Image();
  img.src = url;
  return img;
}
let valley: HTMLImageElement, people: HTMLImageElement;
export function loadFilm() {
  valley ??= image(valleyUrl);
  people ??= image(peopleUrl);
}

function landscape(c: Ctx, tile: number) {
  if (valley.naturalWidth) c.drawImage(valley, (tile % 2) * 836 + 2, tile < 2 ? 2 : 473, 832, 466, 0, 0, 1280, 720);
}

function cutout(c: Ctx, tile: number, x: number, y: number, size: number) {
  if (people.naturalWidth) c.drawImage(people, tile % 2 * 627, tile < 2 ? 0 : 622, 627, tile < 2 ? 616 : 632, x, y, size, size);
}

function shade(c: Ctx, opacity: number) {
  c.fillStyle = 'rgba(9,7,10,' + opacity + ')';
  c.fillRect(0,0,1280,720);
}

function mirror(c: Ctx) {
  c.beginPath();
  c.roundRect(621, 63, 254, 55, 10);
  c.clip();
}

/** Brief mirror insert over the painted road as the house falls away. */
export function houseInMirror(c: Ctx, time: number, reduced: boolean) {
  const home = sprite('plate_return');
  if (!home || time > 4) return;
  c.save();
  c.globalAlpha = 1 - ease(2.5,4,time);
  c.fillStyle='#281c14';
  c.beginPath(); c.roundRect(614,56,268,69,13); c.fill();
  mirror(c);
  // Keep the right edge just past the glass as the house recedes. Even at
  // four seconds the plate spans 258 px, with the parked wagon below the crop.
  const width = 465 / (1 + (reduced ? 1 : time) * .2);
  const height = width * home.h / home.w;
  c.globalAlpha = .85 * (1 - ease(2.5, 4, time));
  c.drawImage(home.img, 877 - width, 119 - .44 * height, width, height);
  c.restore();
}

function farewell(c: Ctx, t: number, drummer: boolean) {
  if (drummer && t < 2.25) {
    shade(c, .38);
    const tap = Math.max(0, Math.cos((t - .45) * Math.PI * 2 / .48)) ** 6 * (t < 1.65 ? 1 : 0);
    cutout(c, 2, 188, 64 - 6 * tap, 690);
    c.fillStyle = '#accdd513';
    c.fillRect(0,0,1280,720);
    c.fillStyle = '#ffeac418';
    c.beginPath(); c.moveTo(850, 0); c.lineTo(1220,0); c.lineTo(600,720); c.lineTo(385,720); c.fill();
    c.strokeStyle = '#2c1f17'; c.lineWidth = 34;
    c.beginPath(); c.moveTo(0,670); c.lineTo(970,630); c.lineTo(1170,0); c.stroke();
  } else {
    shade(c,.3);
    const settled = ease(drummer ? 2.25 : .2, drummer ? 3.65 : 1.8, t);
    c.save();
    c.translate(426, 519 - 260 * (1 - settled));
    c.rotate(.52 * settled);
    c.shadowColor = '#100802b0'; c.shadowBlur = 20; c.shadowOffsetY = 12;
    cutout(c, 3, -246,-246,492);
    c.restore();
  }
  if (drummer) shade(c, 1 - ease(0,.27,Math.abs(t-2.25)));
}

function house(c: Ctx, t: number) {
  const pull = ease(1.7,5.3,t);
  const zoom = 1.5 - pull * .5;
  c.save();
  c.translate(410, 640); c.scale(zoom,zoom); c.translate(-410,-640);
  landscape(c,0);
  shade(c,.8 - .65 * pull);
  const box = sprite('obj_props2_mailbox');
  if (box) {
    c.save(); c.translate(280,742); c.rotate(.12);
    c.drawImage(box.img,-94,-370,188,370); c.restore();
  }
  const lamp = ease(.12,.95,t);
  c.globalCompositeOperation = 'screen';
  for (const x of [248,579]) {
    const y = 602 - 240 * pull;
    const spread = 370 + pull * 125;
    const glow = c.createRadialGradient(x,y,10,x,y,spread);
    glow.addColorStop(0,'rgba(255,209,111,' + .58*lamp + ')');
    glow.addColorStop(1,'#e7842400');
    c.fillStyle = glow; c.fillRect(0,0,1280,720);
  }
  c.restore();
}

function mirrorAttack(c: Ctx, t: number) {
  c.save();
  const close = ease(0,1.7,t) * (1-ease(2,3,t));
  const zoom = 1 + 1.45*close;
  c.translate(748,92 + 190*close); c.scale(zoom,zoom); c.translate(-748,-92);
  const cabin = sprite('plate_drive_cabin');
  if (cabin) c.drawImage(cabin.img,0,0,1280,720);
  // The trip began in daylight. By the time the sleeve slips, the only
  // warmth left outside is a thin strip of sky above the valley.
  const dusk = c.createLinearGradient(0,0,0,720);
  dusk.addColorStop(0,'#1b2649');
  dusk.addColorStop(.31,'#454267');
  dusk.addColorStop(.39,'#9b615c');
  dusk.addColorStop(.51,'#343553');
  dusk.addColorStop(1,'#22223f');
  c.save();
  c.globalCompositeOperation = 'multiply';
  c.fillStyle = dusk;
  c.fillRect(0,0,1280,720);
  c.restore();
  c.save(); mirror(c);
  c.fillStyle = '#201719'; c.fillRect(615,52,268,88);
  const cough = 10 * (Math.max(0, Math.cos((t-.26)*2*Math.PI/.39))**4) * (t < .83 ? 1 : 0);
  cutout(c,0,661,23 + cough + 120*ease(1.55,2.1,t),182);
  c.fillStyle = '#a6babb2b'; c.fillRect(615,52,268,88);
  c.restore();
  if (t > 4) {
    for (const x of [170,806]) {
      c.save(); c.translate(x,520);
      c.rotate(-1.28 * Math.sin((t-4)*Math.PI)**2);
      c.fillStyle='#151414'; c.fillRect(0,-6,362,13);
      c.restore();
    }
  }
  if (t >= 2.7 && t < 4) {
    const reach = ease(2.7,3.8,t);
    cutout(c,1,1280-915*reach,480-448*reach,470+reach*358);
  }
  c.restore();
  shade(c,.12 + .85*(ease(3.66,3.94,t)-ease(4.05,4.76,t)));
}

function lastBus(c: Ctx, t: number, week: Route['week']) {
  landscape(c,2);
  if (!valley.naturalWidth) return;
  const open = ease(.42,1.4,t) - ease(6.88,7.65,t);
  // Slide the glass leaves apart over the steps. The painted jamb masks each boarder.
  c.save();
  c.beginPath(); c.rect(229,264,114,293); c.clip();
  const light = c.createLinearGradient(0,265,0,555);
  light.addColorStop(0,'#ffb647'); light.addColorStop(.58,'#6e391c'); light.addColorStop(1,'#1c130e');
  c.fillStyle=light; c.fillRect(228,260,120,305);
  for (let k=0;k<3;k++) {
    c.fillStyle='#c37f42'; c.fillRect(228,510+k*19,120,4);
  }
  for (const side of [-1,1]) {
    c.drawImage(valley, 188 + (side < 0 ? -37 : 0), 644,37,190,
      286 + (side < 0 ? -57 : 0) + side*55*open,264,58,294);
  }
  c.restore();
  BUS_RIDERS.forEach((type,i) => {
    if (week && !week.bus.includes(type)) return;
    const entry = t - i*1.72;
    const climb = ease(2.35,3.28,entry);
    if (climb >= 1) {
      const portrait = sprite('por_' + type + '_infected');
      if (portrait) {
        c.save(); c.beginPath(); c.rect(380+175*i,299,136,82); c.clip();
        c.filter='brightness(.54) sepia(.5)';
        c.drawImage(portrait.img,389+175*i,377-66*ease(3.25,3.85,entry),110,110);
        c.restore();
      }
      return;
    }
    const progress = clamp01(entry/2.5);
    const x = -100+386*progress, y = 634 - 65*progress - 87*climb;
    c.save();
    if (climb > 0) {
      c.beginPath(); c.rect(229,265,114,310); c.clip();
    }
    c.fillStyle='#170f0b99'; c.beginPath(); c.ellipse(x,y,57,9,0,0,Math.PI*2); c.fill();
    c.translate(x,y); c.scale(-1,1); c.globalAlpha=1-ease(.65,1,climb);
    c.filter='sepia(.38) brightness(.77)';
    drawMobStride(c,type,(Math.max(0,entry)*1.32)%1,217-41*climb);
    c.restore();
  });
}

/** Scale both the ramp and ridge paintings about the lowest tyre. */
export function drawFilmWagon(c: Ctx, x: number, y: number, width: number,
  view: 'front' | 'rear' | 'ferry' | 'parked', distance: number, bounce: number, brake = 0, oneArm = false,
  wagon?: WagonCondition) {
  const front = view === 'front', ferry = view === 'ferry';
  const turn = front && wagonTurn(oneArm);
  const rear = !front && view !== 'parked' && sprite(ferry ? WAGON.ferry : WAGON.occupied);
  const car = turn || rear || sprite(front ? WAGON.front : WAGON.back);
  if (!car) return;
  c.save();
  c.translate(x,y);
  c.scale(width/WAGON.w, width/WAGON.w);
  c.translate(0,WAGON.h * (WAGON.foot[1] - 1));
  // The rear view has a different axle midpoint. The ferry camera
  // looks at the other flank, so the horizontal offset changes sign.
  c.save();
  if (!front) c.translate(
    (ferry ? -1 : 1) * WAGON.w * (WAGON.rearFoot[0] - WAGON.foot[0]),
    WAGON.h * (WAGON.rearFoot[1] - WAGON.foot[1]),
  );
  const sx = WAGON.h * TW / (2 * WAGON.yardHeight), sy = sx * TH / TW;
  c.transform(sx,sy,-sx,sy,0,0);
  wagonContact(c,0,0,ferry ? Math.PI/2 : 0);
  c.restore();
  if (turn) {
    drawDepartingCar(c, {kind:'driving', oneArm, position:{x:0,y:0}, turn, yaw:0, steer:0, distance,
      brake, pitch:0, shake:bounce/(WAGON.h*.009), headlights:0}, {x:0,y:0}, WAGON.h, wagon);
  } else {
    // The driver's replacement door faces the ferry camera, the yellow
    // passenger door faces the ford. Only mirror the static fallback.
    if (ferry && !rear) c.scale(-1,1);
    c.translate(-WAGON.w * WAGON.foot[0], -WAGON.h * WAGON.foot[1]+bounce);
    if (!front) for (const [tx,ty] of WAGON.rearContacts) {
      contactShadow(c, ferry && rear ? WAGON.w-tx : tx, ty-1, 21, 6, .77);
    }
    c.drawImage(car.img,0,0,WAGON.w,WAGON.h);
    if (rear) drawRearWheels(c, rear, ferry, distance);
    if (wagon) {
      parkedWear(c,wagon,!front,ferry && !!rear);
      if (rear) wetTyres(c,ferry ? WAGON.ferryHubs : WAGON.rearHubs,wagon.wet);
    }
    if (rear) {
      c.globalCompositeOperation = 'screen';
      c.globalAlpha *= .14+.86*brake;
      for (const [lx,sy] of WAGON.tailLights) {
        const sx = ferry && rear ? WAGON.w-lx : lx;
        const lamp = c.createRadialGradient(sx,sy,0,sx,sy,9+9*brake);
        lamp.addColorStop(0,'#ffb554'); lamp.addColorStop(.35,'#ff3e10'); lamp.addColorStop(1,'#ff240000');
        c.fillStyle = lamp; c.fillRect(sx-18,sy-18,36,36);
      }
    }
  }
  c.restore();
}

function sunrise(c: Ctx, t: number, returning: boolean, parked: boolean, oneArm: boolean, wagon?: WagonCondition) {
  landscape(c,1);
  const u = returning ? 1-ease(.1,3.5,t) : parked ? .34 : .06 + .91 * (1-(1-clamp01(t/6))**1.45);
  // Follow the bend as it recedes, with the wheels on the gravel.
  const x = 440 + 760*u - 60*ease(.62,1,u);
  const y = 667 - 350*u + 64*Math.sin(u*Math.PI);
  const width = 337/(1+5*u);
  // At the near end, one unit of u covers about eight tiles. Integrate
  // the inverse scale (1 + 5u) to keep the wheels rolling into the bend.
  const distance = 8*(u+2.5*u*u);
  drawFilmWagon(c,x,y,width,returning ? 'front' : parked ? 'parked' : 'rear',
    returning ? 28-distance : distance, parked ? 0 : Math.sin(t*17)*WAGON.w*.005, 0, oneArm, wagon);
  shade(c, .37*(1-ease(0,3,t)));
}

// The fallen pine hides his legs. The orange oilskin and raised hand remain visible
// beside the shelter even with the decision panel open.
function ferryman(c: Ctx, t: number) {
  c.save();
  c.translate(631,414);
  c.rotate(-.08);
  c.lineJoin = 'round';
  c.lineCap = 'round';
  const shape = (path: string, colour: string) => {
    const p = new Path2D(path);
    c.fillStyle = colour; c.fill(p);
    c.strokeStyle = '#352821'; c.lineWidth = 1.6; c.stroke(p);
  };
  const hatch = (path: string, colour: string) => {
    c.strokeStyle = colour; c.lineWidth = 1; c.stroke(new Path2D(path));
  };
  shape('M-33 9L-34 -11L-31 -16Q-32 -34 -13 -44L10 -49Q26 -40 32 -21L35 2Z','#693d27');
  shape('M-26 5L-23 -13L-24 -20Q-25 -37 -10 -45L-6 -29L-4 -1M1 -4L7 -44Q19 -38 21 -24L18 -17L24 -4','#b56829');
  shape('M-12 -63L9 -68L12 -52L5 -42L-5 -43L-11 -52Z','#c78e65');
  shape('M-11 -57L-4 -50L10 -53L7 -43L-3 -38L-11 -46Z','#78675b');
  shape('M-14 -59Q-16 -75 1 -76Q12 -75 13 -67L16 -61Q-5 -64 -20 -58Z','#36383b');
  hatch('M-13 -65Q0 -69 12 -66M0 -75L6 -73L10 -70M-7 -50L-4 -45M4 -49L2 -45M2 -37L-2 -28','#e9c79d88');
  hatch('M-11 -59L-4 -60L-1 -58L-4 -54L0 -53M4 -60L9 -58M-4 -47L5 -47M-22 -17L-8 -15M18 -17L4 -14M-23 -10L-7 -12M16 -9L10 -12M-29 -31L-30 -20L-26 -17','#432919');
  c.fillStyle = '#332721'; c.fillRect(-6,-59,3,2); c.fillRect(4,-59,3,2);
  c.fillStyle = '#e8d4a9'; c.fillRect(-21,-27,13,6); c.fillRect(6,-27,13,6);
  hatch('M-22 -31Q-18 -40 -12 -40L-10 -33M-23 -15L-24 -6M12 -36L18 -28M-30 -11L-26 -9','#f7be76');
  // Break up the big patches of oilskin with the same stable grain as the woods.
  for (let i=0; i<270; i++) {
    const y = -73 + 72*hash2(i,1,7);
    const x = (hash2(i,2,7)-.5) * (y < -41 ? 20 : 45);
    c.fillStyle = i%3 ? '#311c114b' : '#f7d8a443';
    c.fillRect(x,y,1.8,1.2);
  }
  c.save();
  c.translate(24,-32);
  c.rotate(.42+.33*Math.sin(t*5));
  shape('M-9 5L-10 -8L-8 -16L-10 -21L-7 -38L6 -38L9 -20L7 -16L11 -11L10 6Q1 14 -9 5Z','#975126');
  shape('M-5 -37L-11 -48L-9 -51L-5 -47L-5 -56L-1 -56L1 -59L4 -57L8 -54L6 -44L5 -37Z','#bc835b');
  c.fillStyle = '#e8d4a9'; c.fillRect(-7,-31,13,6);
  hatch('M-9 -19L4 -21M-8 -16L-3 -18M-9 -10L5 -14M-8 -7L2 -4M-6 -35L4 -34M-2 -55L-1 -49M3 -56L3 -50M-5 -47L0 -43','#432919');
  hatch('M5 -35L7 -24M5 -22L2 -21M-5 -18L5 -19M8 -10L9 0M-5 5L3 7','#efb575');
  c.restore();
  c.restore();
  // Redraw the near edge of the trunk over the bottom of the coat.
  c.save();
  c.beginPath(); c.moveTo(580,420); c.lineTo(620,413); c.lineTo(684,403); c.lineTo(680,449); c.lineTo(580,451);
  c.clip();
  landscape(c,3);
  c.restore();
}

// The moon has set. At the path beside the shelter the boy looks back
// between his parents, in the same clothes as in the final garden.
function atThePath(c: Ctx) {
  const family = sprite('finale_family');
  if (!family) return;
  const h = 213, w = h * family.w / family.h;
  c.save();
  c.translate(432,573);
  c.beginPath();
  c.ellipse(0,-3,w * .57,10,-.04,0,Math.PI*2);
  c.fillStyle = '#21160977';
  c.fill();
  c.drawImage(family.img,-w / 2,-h,w,h);
  c.restore();
}

export function paintFilm(c: Ctx, shot: Shot, t: number, week: Route['week'], wagon?: WagonCondition) {
  const oneArm = !!week?.oneArm;
  c.save();
  switch (shot) {
    case 'detour': house(c,t); break;
    case 'cold': mirrorAttack(c,t); break;
    case 'bus': lastBus(c,t,week); break;
    case 'survivors': sunrise(c,t,false,false,oneArm,wagon); break;
    case 'ridge': sunrise(c,t,false,true,oneArm,wagon); break;
    case 'sunday':
      if (t < 3.5) sunrise(c,t,true,false,oneArm,wagon);
      else {
        const hall = sprite('plate_finale_shed');
        // Frame the shed from inside. The moon stays out of this Sunday
        // morning shot, and the Cook covers the guitar on the mower now
        // that Hugo is playing it in the foreground.
        if (hall) c.drawImage(hall.img,384,112,896,504,0,0,1280,720);
        cutout(c,2,185,85,652);
        cutout(c,3,-48,360 + 12*Math.sin(t*7),530);
      }
      shade(c,1-ease(0,.42,Math.abs(t-3.5)));
      break;
    case 'farewell': farewell(c,t,!!week?.drummer); break;
    case 'forest':
      landscape(c,3);
      ferryman(c,t);
      if (week?.wolves) atThePath(c);
      break;
  }
  c.restore();
}
