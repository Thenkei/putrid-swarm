import type { WagonCondition } from '../core/wagon-condition';
import { parkedWear, wetTyres } from './wagon-wear';
import valleyUrl from '../assets/escape-valley.webp';
import peopleUrl from '../assets/escape-passengers.webp';
import cabinUrl from '../assets/escape-cabin.webp';
import busUrl from '../assets/escape-bus-inside.webp';
import { BUS_RIDERS, type EscapeEnding, type Route } from '../core/escape';
import { sprite } from '../engine/assets';
import { drawDepartingCar, drawRearWheels, wagonTurn } from './car-departure';
import { TH, TW } from './projection';
import { WAGON } from './registration';
import { wagonContact } from './yard-contacts';
import { contactShadow } from './shadows';
import { drawMobStride } from './infected';
import { smoothstep as ease, clamp01 } from './noise';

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
let valley: HTMLImageElement, people: HTMLImageElement, cabin: HTMLImageElement, bus: HTMLImageElement;
export function loadFilm() {
  valley ??= image(valleyUrl);
  people ??= image(peopleUrl);
  cabin ??= image(cabinUrl);
  bus ??= image(busUrl);
}

function landscape(c: Ctx, tile: number) {
  if (valley.naturalWidth) c.drawImage(valley, (tile % 2) * 836 + 2, tile < 2 ? 2 : 473, 832, 466, 0, 0, 1280, 720);
}

function cutout(c: Ctx, tile: number, x: number, y: number, size: number) {
  if (people.naturalWidth) c.drawImage(people, tile % 2 * 627, tile < 2 ? 0 : 622, 627, tile < 2 ? 616 : 632, x, y, size, size);
}

// What tools/escape-cabin.mjs cuts out of the cabin's painting, in that painting's own pixels: the corner of the
// windscreen, then a row of the two wipers, then a row of what each lies on.
const CABIN_W = 1672;
const CORNER = { x: 692, y: 190, w: 980, h: 551 };
const WIPER = { w: 500, h: 76, top: 560 };
const WIPERS = [{ x: 410, y: 619, spindle: [430.5, 678.5] }, { x: 1032, y: 619, spindle: [1051, 671.2] }] as const;
/** Seconds the wipers take to go up and come back. */
const SWEEP = 1.2;
/** In the ditch: when they start, and the seconds of one stroke. */
export const WIPING = { from: 4, stroke: SWEEP / 2 } as const;

function wiper(c: Ctx, side: 0 | 1, row: 0 | 1) {
  const { x, y } = WIPERS[side];
  if (cabin.naturalWidth) c.drawImage(cabin, side * WIPER.w, WIPER.top + row * WIPER.h, WIPER.w, WIPER.h, x, y, WIPER.w, WIPER.h);
}

/** Over the painted cabin: both wipers leave the bonnet and beat. */
function wipe(c: Ctx, age: number) {
  c.save();
  c.scale(1280 / CABIN_W, 1280 / CABIN_W);
  for (const side of [0, 1] as const) {
    const [x, y] = WIPERS[side].spindle;
    wiper(c, side, 1);
    c.save();
    c.translate(x, y); c.rotate(-1.28 * Math.sin(age * Math.PI / SWEEP) ** 2); c.translate(-x, -y);
    wiper(c, side, 0);
    c.restore();
  }
  c.restore();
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

/** With a drummer, the farewell opens at the car's window: the second it gives way to the boot, and how long the dark between them takes. */
export const WINDOW = { until: 2.25, dark: .27 } as const;

/**
 * The guitar on her way into the open boot: held over its sill (0), then lying across what is loaded, at the scale of the
 * car, the head of her neck on the rolled blanket (1). She stays there as long as the boot is seen.
 */
export function layGuitar(c: Ctx, laid = 1) {
  const from = (held: number, lying: number) => held + (lying - held) * laid;
  const size = from(330, 226);
  c.save();
  c.translate(from(500, 528), from(430, 318));
  c.rotate(from(.72, .92));
  // Out of the daylight, and her shadow comes in under her.
  c.filter = `brightness(${from(1, .86)})`;
  c.shadowColor = '#100802b0'; c.shadowBlur = from(20, 6); c.shadowOffsetX = from(0, 2); c.shadowOffsetY = from(26, 5);
  cutout(c, 3, -size / 2, -size / 2, size);
  c.restore();
}

function farewell(c: Ctx, t: number, drummer: boolean) {
  if (drummer && t < WINDOW.until) {
    // From the driver's seat. The boot stands open behind, so the road out is what the glass shows.
    const road = sprite('plate_drive_cabin');
    if (road) {
      const k = road.w / CABIN_W;
      c.drawImage(road.img, CORNER.x * k, CORNER.y * k, CORNER.w * k, CORNER.h * k, 0, 0, 1280, 720);
    }
    shade(c, .2);
    const tap = Math.max(0, Math.cos((t - .45) * Math.PI * 2 / .48)) ** 6 * (t < 1.65 ? 1 : 0);
    cutout(c, 2, 392, 70 - 6 * tap, 690);
    c.fillStyle = '#accdd513';
    c.fillRect(0,0,1280,720);
    c.fillStyle = '#ffeac418';
    c.beginPath(); c.moveTo(850, 0); c.lineTo(1220,0); c.lineTo(600,720); c.lineTo(385,720); c.fill();
    c.save();
    c.scale(1280 / CORNER.w, 720 / CORNER.h); c.translate(-CORNER.x, -CORNER.y);
    wiper(c, 1, 0);
    if (cabin.naturalWidth) c.drawImage(cabin, 0, 0, CORNER.w, CORNER.h, CORNER.x, CORNER.y, CORNER.w, CORNER.h);
    c.restore();
  } else {
    shade(c,.3);
    layGuitar(c, ease(drummer ? WINDOW.until : .2, drummer ? 3.65 : 1.8, t));
  }
  if (drummer) shade(c, 1 - ease(0,WINDOW.dark,Math.abs(t-WINDOW.until)));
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
  // Brought down by no more than the zoom gives above the mirror: the daylight plate lies under this one.
  c.translate(748,92*zoom); c.scale(zoom,zoom); c.translate(-748,-92);
  const seat = sprite('plate_drive_cabin');
  if (seat) c.drawImage(seat.img,0,0,1280,720);
  // They start while everything is black, and go on under the card.
  if (t > WIPING.from) wipe(c, t - WIPING.from);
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
  // The back of the car, over the painted glass, which still shows a little once the seat is empty.
  c.fillStyle = '#20171998'; c.fillRect(615,52,268,88);
  const cough = 10 * (Math.max(0, Math.cos((t-.26)*2*Math.PI/.39))**4) * (t < .83 ? 1 : 0);
  cutout(c,0,661,23 + cough + 120*ease(1.55,2.1,t),182);
  c.fillStyle = '#a6babb2b'; c.fillRect(615,52,268,88);
  c.restore();
  if (t >= 2.7 && t < 4) {
    const reach = ease(2.7,3.8,t);
    cutout(c,1,1280-915*reach,480-448*reach,470+reach*358);
  }
  c.restore();
  shade(c,.12 + .85*(ease(3.66,3.94,t)-ease(4.05,4.76,t)));
}

/** The opening of the bus's door in the sheet, which tools/escape-bus-inside.py fills to its outline. */
const DOORWAY = { x: 150, y: 642, w: 76, h: 194 } as const;

function lastBus(c: Ctx, t: number, week: Route['week']) {
  landscape(c,2);
  if (!valley.naturalWidth) return;
  const open = ease(.42,1.4,t) - ease(6.88,7.65,t);
  // Slide the glass leaves apart over the lit steps. The painted jamb masks each boarder. Shut, the painting has it all.
  if (open > 0 && bus.naturalWidth) {
    const { x, y, w, h } = DOORWAY, across = 1280/832, down = 720/466;
    c.drawImage(bus, (x-2)*across, (y-473)*down, w*across, h*down);
    c.save();
    c.beginPath(); c.roundRect(230,263,111,296,[10,10,0,0]); c.clip();
    for (const side of [-1,1]) {
      c.drawImage(valley, 188 + (side < 0 ? -37 : 0), 644,37,190,
        286 + (side < 0 ? -57 : 0) + side*55*open,264,58,294);
    }
    c.restore();
  }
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
    // Up the steps, then on down the aisle: the jamb hides each of them before a window shows them again.
    const progress = Math.max(0,entry)/2.5;
    const x = -100+386*progress, y = 634 - 65*Math.min(1,progress) - 87*climb;
    c.save();
    if (climb > 0) {
      c.beginPath(); c.rect(230,265,111,310); c.clip();
    }
    contactShadow(c,x,y,64,12,.8);
    c.translate(x,y); c.scale(-1,1); c.globalAlpha=1-ease(.86,1,climb);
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

/** Where tools/roadside-people.py laid his two pictures in the pines' painting, two of their pixels to one of the stage. */
const FERRYMAN = { x: 620, y: 326 } as const;
/** What of the fallen pine is before him: its trunk, and the branch that came down across his chest. */
const PINE = [
  [712,401], [690,403.1], [672,404.9], [664,405.2], [657,401], [645,390.8], [633,380.4], [624,372.7], [618,367.5], [618,378.7],
  [623,383], [634,393.8], [641,400.6], [645.6,406], [644.5,409.6], [637,411.2], [622,412.6], [618,413], [618,430], [712,430],
] as const;

// The pine holds him from the chest down, a hand on the branch and the other on the bark. The orange oilskin remains
// visible beside the shelter even with the decision panel open.
function ferryman(c: Ctx, t: number) {
  const bust = sprite('road_ferryman'), hands = sprite('road_ferryman_arm');
  if (!bust || !hands) return;
  // He heaves at the trunk, gets his breath back, and heaves again. His hands stay on the wood.
  const heave = Math.max(0,Math.sin(t*1.3+.4))**.5;
  c.save();
  c.translate(665,416);
  c.rotate(-.018*heave);
  c.translate(0,-1.4*heave - .25*heave*Math.sin(t*19) - .35*Math.sin(t*1.9));
  c.drawImage(bust.img,FERRYMAN.x-665,FERRYMAN.y-416,bust.w/2,bust.h/2);
  c.restore();
  // Redraw the wood over his coat.
  c.save();
  c.beginPath();
  for (const [x,y] of PINE) c.lineTo(x,y);
  c.clip();
  landscape(c,3);
  c.restore();
  c.drawImage(hands.img,FERRYMAN.x,FERRYMAN.y,hands.w/2,hands.h/2);
}

// The moon has set. At the path beside the shelter the boy looks back
// between his parents, in the same clothes as in the final garden.
function atThePath(c: Ctx) {
  const family = sprite('finale_family');
  if (!family) return;
  const h = 213, w = h * family.w / family.h;
  c.save();
  c.translate(432,573);
  // Under a sky of mist a shadow has no edge: it is only darker between their feet.
  c.save();
  c.translate(2,-5);
  c.scale(w * .68,14);
  const under = c.createRadialGradient(0,0,0,0,0,1);
  under.addColorStop(0,'#211609d0');
  under.addColorStop(.55,'#21160985');
  under.addColorStop(1,'#21160900');
  c.fillStyle = under;
  c.fillRect(-1,-1,2,2);
  c.restore();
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
        // Frame the shed from inside. The Cook covers the guitar on the
        // mower now that Hugo is playing it in the foreground.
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
