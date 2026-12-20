import { LOCATION_IDS, type GameState, type LocationId, type LocationProgress, type ResourceId } from '../core/types';
import { DAY_HOURS, DAY_START_HOUR, LOCATIONS } from '../core/data/locations';
import { MIGRATION_NIGHT } from '../core/data/waves';
import { visitKeyFor } from '../core/game';
import { drawAnimal } from '../render/life-art';
import { locationPlate } from '../core/pictures';
import { sprite } from '../engine/assets';
import { STAGE_H, STAGE_W } from '../engine/app';
import { seeded, smoothstep } from '../render/noise';
import { contactShadow } from '../render/prop-paint';
import { PLACE_SHAPES } from './place-shapes';
import { platePoint } from './common';
import { emptyShelves } from './empty-shelves';

type Brush = CanvasRenderingContext2D;
type Edge = readonly [number, number, number, number];
type Room = {
  // Stage coordinates, just like the pinned notes. The long edges describe
  // shelf recesses and the deepest contacts below furniture.
  shade: readonly Edge[];
  gleam: readonly Edge[];
  paper: readonly [key: string, x: number, y: number, slope: number];
  drawer?: readonly [key: string, x: number, y: number, w: number, h: number, slope: number];
};
const rooms: Record<LocationId, Room> = {
  shed: {
    shade: [[231, 590, 557, 441], [786, 389, 921, 411], [968, 224, 1189, 266], [970, 363, 1197, 402]],
    gleam: [[270, 350, 301, 343], [465, 204, 494, 198], [990, 275, 1167, 307]],
    drawer: ['drawers', 791, 249, 40, 29, .16], paper: ['bench', 192, 380, .31],
  },
  garage: {
    shade: [[265, 530, 558, 389], [996, 344, 1104, 377], [1058, 151, 1241, 202], [608, 408, 890, 294]],
    gleam: [[737, 323, 821, 295], [996, 267, 1085, 292], [297, 132, 335, 118]],
    drawer: ['toolchest', 1002, 286, 77, 12, .31], paper: ['workbench', 269, 305, -.42],
  },
  hardware: {
    shade: [[123, 579, 260, 625], [259, 625, 548, 504], [86, 288, 342, 212], [632, 669, 808, 589], [863, 403, 1153, 505]],
    gleam: [[261, 346, 299, 335], [720, 245, 753, 235], [632, 598, 812, 513]],
    paper: ['counter', 465, 383, -.31],
  },
  grocery: {
    shade: [[143, 225, 497, 119], [142, 301, 474, 203], [173, 506, 482, 398], [701, 508, 902, 424],
      [699, 305, 868, 237], [705, 371, 885, 300], [702, 431, 892, 358], [916, 290, 1137, 356]],
    gleam: [[306, 281, 363, 266], [676, 582, 835, 540], [704, 298, 855, 237], [675, 116, 663, 183]],
    paper: ['batteries', 304, 371, -.28],
  },
  post: {
    shade: [[144, 379, 465, 273], [169, 205, 464, 116], [633, 551, 1018, 663], [941, 325, 1131, 383]],
    gleam: [[795, 336, 845, 349], [808, 387, 854, 397], [398, 476, 451, 462]],
    paper: ['parcels', 382, 327, -.29],
  },
  police: {
    shade: [[47, 372, 206, 325], [270, 344, 361, 388], [600, 580, 901, 664], [601, 269, 777, 318]],
    gleam: [[982, 241, 1045, 257], [120, 225, 192, 204], [350, 240, 405, 224]],
    drawer: ['desk', 372, 296, 36, 27, -.38], paper: ['radios', 115, 278, -.29],
  },
  townhall: {
    shade: [[640, 280, 1002, 378], [654, 207, 997, 283], [675, 568, 931, 629], [102, 602, 208, 632]],
    gleam: [[957, 152, 1000, 164], [444, 314, 471, 287], [807, 486, 839, 494]],
    drawer: ['sideboard', 781, 210, 82, 23, .17], paper: ['leaflets', 948, 552, .2],
  },
};

// Sills on the uncropped paintings. Light, birds and gusts stay within
// the same panes when the camera or cursor moves over the search spots.
const windows: Record<LocationId, readonly [x: number, y: number, w: number, slope: number]> = {
  shed: [60, 377, 168, -.29], garage: [84, 214, 144, -.47],
  hardware: [756, 223, 132, .2], grocery: [878, 137, 124, .22],
  post: [672, 164, 180, .2], police: [198, 256, 116, -.33], townhall: [192, 336, 138, -.35],
};

export function streetWindow(c: Brush, id: LocationId, state: GameState, t: number) {
  const [x, y, w, slope] = windows[id];
  const hours = DAY_START_HOUR + DAY_HOURS - state.hoursLeft;
  const top = platePoint(locationPlate(id, state.day), 0, 0).y;
  c.save();
  c.translate(x, y + top);
  c.transform(1, slope, 0, 1, 0, 0);
  if (hours < 12 && state.day !== MIGRATION_NIGHT) {
    // At the sill until the first lot has disturbed the room.
    if (!state.flags[visitKeyFor(state, id)] && (LOCATION_IDS.indexOf(id) + state.day + state.locations[id].visits) % 3 !== 0) {
      const perch = (id === 'shed' ? .58 : id === 'townhall' ? .79 : .43) * w;
      const pigeon = id === 'townhall' || id === 'post' || id === 'police';
      contactShadow(c, perch, 10, 20, 4, 0, .56);
      c.transform(1, -slope, 0, 1, perch, 10);
      drawAnimal(c, pigeon ? 4 : 0, t % 3.8 > 3.39 ? 1 : 0, 0, 1, 55, slope < 0);
    }
  } else if (hours >= 12) {
    const height = Math.min(115, y - 67 - Math.abs(slope * w));
    c.beginPath(); c.rect(0, -height, w, height); c.clip();
    const dark = smoothstep(13, 18, hours);
    c.fillStyle = 'rgba(58,38,33,' + .58 * dark + ')';
    c.fillRect(0, -123, w, 130);
    for (let i = 0; i < 6; i++) {
      const f = (t * .33 + i * .381) % 1;
      const gust = Math.sin(t * 3 + i * 7);
      c.save();
      c.translate(i * w / 6 + 25 * gust, -133 + f * 148);
      c.rotate(5 * f + gust); c.fillStyle = i % 2 ? '#913c18a8' : '#db8316d9';
      c.beginPath(); c.ellipse(0, 0, 6, 1 + 2 * Math.abs(gust), 0, 0, Math.PI * 2); c.fill();
      c.restore();
    }
  }
  c.restore();
}

// Sample the actual painted front once the drawer has been searched. Only
// the newly visible interior, side panel and shadow need to be painted.
function opened(c: Brush, plate: string, [, x, y, w, h, slope]: NonNullable<Room['drawer']>, amount: number) {
  const art = sprite(plate);
  if (!art) return;
  const scale = Math.max(STAGE_W / art.w, STAGE_H / art.h);
  const a = platePoint(plate, 0, 0);
  if (amount <= 0) return;
  const dx = (slope > 0 ? -24 : 23) * amount;
  const dy = 17 * amount;
  c.save();
  c.translate(x, y);
  c.transform(1, slope, 0, 1, 0, 0);
  c.shadowColor = '#281404db';
  c.shadowBlur = 7;
  c.shadowOffsetY = 7;
  c.fillStyle = '#281b12';
  c.fillRect(0, 0, w, h);
  c.beginPath();
  const edge = dx < 0 ? w : 0;
  c.moveTo(edge, 0);
  c.lineTo(edge + dx, dy);
  c.lineTo(edge + dx, dy + h);
  c.lineTo(edge, h);
  c.fillStyle = '#674532';
  c.fill();
  c.shadowColor = 'transparent';
  c.strokeStyle = '#bc8e57';
  c.lineWidth = 2;
  c.fillStyle = '#30211b';
  c.beginPath();
  c.moveTo(0, 0); c.lineTo(dx, dy); c.lineTo(w + dx, dy); c.lineTo(w, 0);
  c.closePath();
  c.fill();
  c.stroke();
  c.translate(dx, dy);
  c.beginPath(); c.rect(0, 0, w, h); c.clip();
  c.transform(1, -slope, 0, 1, 0, 0);
  c.drawImage(art.img, a.x - x, a.y - y, art.w * scale, art.h * scale);
  c.restore();
}

function traces(c: Brush, id: LocationId, plate: string, indices: readonly number[], amount = 1) {
  const room = rooms[id];
  for (const index of indices) {
    const spot = LOCATIONS[id].spots[index];
    if (!spot) continue;
    const shape = PLACE_SHAPES[plate]?.[spot.key];
    if (!shape?.length) continue;
    // Desaturate the emptied part within its own traced boundary, with
    // broken dust at the bottom. Never mark an undiscovered spot.
    c.save();
    c.beginPath();
    for (const [x, y] of shape) {
      const p = platePoint(plate, x / 100, y / 100);
      c.lineTo(p.x, p.y);
    }
    c.clip();
    c.globalAlpha *= amount;
    const p = platePoint(plate, spot.x, spot.y);
    const smudge = c.createRadialGradient(p.x, p.y, 0, p.x, p.y, 126);
    smudge.addColorStop(0, '#30231baa');
    smudge.addColorStop(1, '#32190c00');
    c.fillStyle = smudge;
    c.fillRect(p.x - 126, p.y - 126, 252, 252);
    // Narrow gaps left between the painted boards. The trace is clipped
    // to the pile on this plate and survives a second trip to the shop.
    if (spot.key === 'timber' || spot.key === 'boards') {
      c.save();
      c.translate(p.x, p.y);
      c.rotate(spot.key === 'boards' ? -.13 : .055);
      for (const x of [-9, 36]) {
        const hollow = c.createLinearGradient(x, 0, x + 17, 0);
        hollow.addColorStop(0, '#35190df0');
        hollow.addColorStop(.73, '#562e15ef');
        hollow.addColorStop(1, '#28180eef');
        c.fillStyle = hollow;
        c.fillRect(x, -235, 17, 470);
        c.fillStyle = '#ffc57995';
        c.fillRect(x + 17, -235, 2, 470);
        c.fillStyle = '#aa7546';
        c.fillRect(x, 4, 17, 3);
        c.fillStyle = '#3a2517';
        c.fillRect(x + 3, 4, 2, 2);
      }
      c.restore();
    }
    const r = seeded(381 + index);
    for (let j = 0; j < 31; j++) {
      c.fillStyle = j % 3 ? '#31170970' : '#f7d4949c';
      c.fillRect(p.x + r() * 130 - 65, p.y + r() * 29, 1 + r() * 9, 1 + r() * 2);
    }
    c.restore();
    // The opening follows the shelf itself, including the side where a
    // cylindrical roll used to end, rather than the old object's outline.
    c.save();
    c.globalAlpha *= amount;
    emptyShelves(c, id, spot.key, platePoint(plate, 0, 0).y);
    c.restore();
    if (room.drawer?.[0] === spot.key) opened(c, plate, room.drawer, amount);
    if (id === 'post' && spot.key === 'parcels') parcel(c, amount);
    const [key, x, y, slope] = room.paper;
    if (key !== spot.key) continue;
    if (id === 'grocery') {
      // The batteries are baked into the two tiers of the countertop stand.
      c.save();
      c.globalAlpha *= smoothstep(.5, 1, amount);
      c.translate(205, 306);
      c.transform(1, -.28, .4, 1, 0, 0);
      for (const [left, top, width, height] of [[0, 0, 47, 21], [0, 33, 48, 26]] as const) {
        const well = c.createLinearGradient(0, top, 0, top + height);
        well.addColorStop(0, '#381d12');
        well.addColorStop(.68, '#55331f');
        well.addColorStop(.7, '#835838');
        well.addColorStop(1, '#57321c');
        c.fillStyle = well; c.fillRect(left, top, width, height);
        c.fillStyle = '#bf9056'; c.fillRect(left, top + height, width, 1.5);
        const grain = seeded(135 + top);
        for (let i = 0; i < 80; i++) {
          c.fillStyle = i % 2 ? '#f0ce8530' : '#1f09083d';
          c.fillRect(left + grain() * (width - 4), top + grain() * height, grain() * 5, 1);
        }
      }
      c.restore();
    }
    // Torn labels, receipts or paper wrapping remain on the working surface.
    c.save();
    c.globalAlpha *= amount;
    c.translate(x, y + 10 * (1 - amount));
    c.transform(1, slope, -.32, .56, 0, 0);
    for (const offset of [-6, 9]) {
      c.rotate(offset * .027);
      c.fillStyle = '#27160cb5'; c.fillRect(offset - 18, -9, 37, 29);
      c.fillStyle = offset < 0 ? '#b08755' : '#efce95'; c.fillRect(offset - 18, -12, 36, 28);
      c.fillStyle = '#785031'; c.fillRect(offset - 13, -7, 17, 3);
      c.fillRect(offset - 13, 1, 23, 1.5);
    }
    c.restore();
  }
}

export function roomDetails(id: LocationId, day: number, progress: LocationProgress,
  scuffs: ReadonlySet<number>, pulling?: number) {
  const canvas = document.createElement('canvas');
  canvas.width = STAGE_W;
  canvas.height = STAGE_H;
  const c = canvas.getContext('2d')!;
  for (const [x, y, u, v] of rooms[id].shade) {
    contactShadow(c, (x + u) / 2, (y + v) / 2, Math.hypot(u - x, v - y) * .63, 24, Math.atan2(v - y, u - x), .56);
  }
  const plate = locationPlate(id, day);
  traces(c, id, plate, progress.searched.filter(i => i !== pulling));
  for (const index of scuffs) {
    if (progress.searched.includes(index)) continue;
    const spot = LOCATIONS[id].spots[index]!;
    const p = platePoint(plate, spot.x, spot.y);
    // A disturbed patch remains for this visit. The container stays closed
    // and the spot remains available for another attempt.
    const r = seeded(875 + index);
    for (let i = 0; i < 13; i++) {
      const x = p.x + 68 * (r() - .5), y = p.y + 12 + r() * 14;
      c.strokeStyle = i % 2 ? '#f5c9849e' : '#2d120ec4';
      c.lineWidth = 1 + r() * 2;
      c.beginPath(); c.moveTo(x, y); c.lineTo(x + 4 + r() * 10, y - 4); c.stroke();
    }
  }
  return canvas;
}

export function roomLight(c: Brush, id: LocationId, source: number, dusk: number, time: number) {
  const evening = smoothstep(.36, 1, dusk);
  c.save();
  c.globalCompositeOperation = 'multiply';
  const shadow = c.createRadialGradient(source, 72, 0, source, 72, 1060);
  shadow.addColorStop(0, '#fff5e3');
  shadow.addColorStop(.52, '#d6c6cee6');
  shadow.addColorStop(1, '#8d8ca6');
  c.globalAlpha = .26 + .72 * evening;
  c.fillStyle = shadow;
  c.fillRect(0, 0, STAGE_W, STAGE_H);
  c.globalCompositeOperation = 'screen';
  const lowSun = Math.max(0, 1 - dusk * 3) + .8 * smoothstep(.5, .82, dusk) * (1 - smoothstep(.82, 1, dusk));
  if (lowSun > 0) {
    const wash = c.createRadialGradient(source, 128, 0, source, 128, 790);
    wash.addColorStop(0, '#ffb35c');
    wash.addColorStop(1, '#dc782400');
    c.globalAlpha = .14 * lowSun;
    c.fillStyle = wash;
    c.fillRect(0, 0, STAGE_W, STAGE_H);
  }
  for (const [x, y, u, v] of rooms[id].gleam) {
    const at = .5 + .31 * Math.sin(time * .62 + y);
    const g = c.createLinearGradient(x, y, u, v);
    g.addColorStop(0, '#ffefcc00');
    g.addColorStop(at, '#fff4cc');
    g.addColorStop(1, '#ffefcc00');
    c.globalAlpha = (.75 - evening * .47) * (.79 + .21 * Math.cos(time + x));
    c.strokeStyle = g;
    c.lineWidth = 2.5;
    c.shadowColor = '#ffd98d';
    c.shadowBlur = 5;
    c.beginPath(); c.moveTo(x, y); c.lineTo(u, v); c.stroke();
  }
  c.restore();
}

// The upper parcel on the postal cart. The creases stay on the edges of
// the box as the two flaps swing up, then fall outwards.
function parcel(c: Brush, opening: number) {
  if (!opening) return;
  c.save();
  c.translate(351, 248);
  const panel = (x: number, y: number, colour: string) => {
    c.beginPath();
    c.moveTo(0, 0); c.lineTo(49, -12);
    c.lineTo(49 + x, -12 + y); c.lineTo(x, y);
    c.closePath(); c.fillStyle = colour; c.fill(); c.stroke();
  };
  c.strokeStyle = '#5c311c'; c.lineWidth = 2;
  panel(50, 17, '#311c13');
  for (const side of [1, -1]) {
    const turn = Math.PI * .83 * smoothstep(side < 0 ? .14 : 0, 1, opening);
    c.save();
    if (side < 0) c.translate(50, 17);
    const across = side * Math.cos(turn);
    panel(25 * across, 8.5 * across - 25 * Math.sin(turn), turn < Math.PI / 2 ? '#a46839' : '#cc9155');
    c.restore();
  }
  c.restore();
}

export interface SearchMotion {
  readonly index: number;
  readonly item: ResourceId | undefined;
  age: number;
}

export const SEARCH_SECONDS = .94;

export function drawSearch(c: Brush, id: LocationId, day: number, motion: SearchMotion) {
  const { age, index } = motion;
  const plate = locationPlate(id, day);
  traces(c, id, plate, [index], smoothstep(0, .35, age));
}

export function takeFind(c: Brush, id: LocationId, day: number, motion: SearchMotion) {
  const { age, item, index } = motion;
  if (!item) return;
  const plate = locationPlate(id, day);
  const spot = LOCATIONS[id].spots[index]!;
  const drawer = rooms[id].drawer;
  const art = sprite('icons_' + item);
  if (!art) return;
  const source = drawer?.[0] === spot.key
    ? { x: drawer[1] + drawer[3] / 2 - 7, y: drawer[2] + 11 }
    : spot.key === 'parcels' ? { x: 402, y: 250 }
    : spot.key === 'springbin' ? { x: 581, y: 511 }
    : spot.key === 'batteries' ? { x: 238, y: 323 }
    : platePoint(plate, spot.x, spot.y);
  const lift = smoothstep(.16, .46, age);
  const pull = smoothstep(.51, SEARCH_SECONDS, age);
  const size = 25 + lift * 32 + 73 * pull;
  const x = source.x + 10 * lift + (682 - source.x) * .48 * pull;
  const y = source.y - 33 * lift + (830 - source.y) * pull;
  c.save();
  c.translate(x, y);
  c.rotate(-.16 * lift + .28 * pull);
  c.globalAlpha *= smoothstep(.13, .24, age);
  c.shadowColor = '#201008b0'; c.shadowBlur = 5; c.shadowOffsetY = 4;
  const h = size * art.h / art.w;
  c.drawImage(art.img, -size / 2, -h / 2, size, h);
  c.restore();
  // Pull the painted right hand back along its forearm. Keep the left
  // hand free even when both are available, as in the one-arm story.
  const hand = sprite('radio_hands_dial');
  if (!hand) return;
  const reach = smoothstep(.08, .35, age);
  const handWidth = 98 + 85 * pull;
  c.save();
  c.translate(x + size * .28, y + size * .04);
  c.rotate(-.18 + .42 * (source.x - 640) / 640);
  const length = handWidth * hand.h / hand.w;
  c.translate(0, (1 - reach) * 780);
  // The wrist stays small at the back of the room. Widen the sleeve
  // towards the elbow in the foreground without stretching the hand.
  const cuff = hand.h * .44;
  const lengthOnScreen = Math.max(.56 * length, (797 - y) * 1.15);
  c.drawImage(hand.img, 0, 0, hand.w, cuff, -.4 * handWidth, -.125 * length, handWidth, .44 * length);
  const bands = 32;
  for (let i = 0; i < bands; ++i) {
    const t = i / bands;
    const width = handWidth + t * Math.max(0, lengthOnScreen * .32 - handWidth * .19);
    c.drawImage(hand.img, 0, cuff + t * (hand.h - cuff), hand.w, (hand.h - cuff) / bands,
      -.4 * width, .315 * length + t * lengthOnScreen - 1, width, lengthOnScreen / bands + 1);
  }
  c.restore();
}
