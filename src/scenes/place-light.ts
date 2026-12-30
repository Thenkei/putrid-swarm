import { LOCATION_IDS, type GameState, type LocationId, type LocationProgress } from '../core/types';
import { DAY_HOURS, DAY_START_HOUR, LOCATIONS } from '../core/data/locations';
import { MIGRATION_NIGHT } from '../core/data/waves';
import { visitKeyFor } from '../core/game';
import { drawAnimal } from '../render/life-art';
import { locationPlate } from '../core/pictures';
import { STAGE_H, STAGE_W } from '../engine/app';
import { seeded, smoothstep } from '../render/noise';
import { contactShadow } from '../render/prop-paint';
import { PLACE_SHAPES } from './place-shapes';
import { platePoint } from './common';
import { emptyShelves } from './empty-shelves';
import { drawOpened, drawPaper, drawPile } from './searched';

type Brush = CanvasRenderingContext2D;
type Edge = readonly [number, number, number, number];
type Room = {
  // Stage coordinates, just like the pinned notes. The long edges describe
  // shelf recesses and the deepest contacts below furniture.
  shade: readonly Edge[];
  gleam: readonly Edge[];
};
const rooms: Record<LocationId, Room> = {
  shed: {
    shade: [[231, 590, 557, 441], [786, 389, 921, 411], [968, 224, 1189, 266], [970, 363, 1197, 402]],
    gleam: [[270, 350, 301, 343], [465, 204, 494, 198], [990, 275, 1167, 307]],
  },
  garage: {
    shade: [[265, 530, 558, 389], [996, 344, 1104, 377], [1058, 151, 1241, 202], [608, 408, 890, 294]],
    gleam: [[737, 323, 821, 295], [996, 267, 1085, 292], [297, 132, 335, 118]],
  },
  hardware: {
    shade: [[123, 579, 260, 625], [259, 625, 548, 504], [86, 288, 342, 212], [632, 669, 808, 589], [863, 403, 1153, 505]],
    gleam: [[261, 346, 299, 335], [720, 245, 753, 235], [632, 598, 812, 513]],
  },
  grocery: {
    shade: [[143, 225, 497, 119], [142, 301, 474, 203], [173, 506, 482, 398], [701, 508, 902, 424],
      [699, 305, 868, 237], [705, 371, 885, 300], [702, 431, 892, 358], [916, 290, 1137, 356]],
    gleam: [[306, 281, 363, 266], [676, 582, 835, 540], [704, 298, 855, 237], [675, 116, 663, 183]],
  },
  post: {
    shade: [[144, 379, 465, 273], [169, 205, 464, 116], [633, 551, 1018, 663], [941, 325, 1131, 383]],
    gleam: [[795, 336, 845, 349], [808, 387, 854, 397], [398, 476, 451, 462]],
  },
  police: {
    shade: [[47, 372, 206, 325], [270, 344, 361, 388], [600, 580, 901, 664], [601, 269, 777, 318]],
    gleam: [[982, 241, 1045, 257], [120, 225, 192, 204], [350, 240, 405, 224]],
  },
  townhall: {
    shade: [[640, 280, 1002, 378], [654, 207, 997, 283], [675, 568, 931, 629], [102, 602, 208, 632]],
    gleam: [[957, 152, 1000, 164], [470, 293, 487, 278], [807, 486, 839, 494]],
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

/** Keeps the brush within the thing's own traced outline. False where it has none. */
function within(c: Brush, plate: string, key: string): boolean {
  const shape = PLACE_SHAPES[plate]?.[key];
  if (!shape?.length) return false;
  c.beginPath();
  for (const [x, y] of shape) {
    const p = platePoint(plate, x / 100, y / 100);
    c.lineTo(p.x, p.y);
  }
  c.clip();
  return true;
}

function darken(c: Brush, { x, y }: { readonly x: number; readonly y: number }) {
  const smudge = c.createRadialGradient(x, y, 0, x, y, 126);
  smudge.addColorStop(0, '#30231baa');
  smudge.addColorStop(1, '#32190c00');
  c.fillStyle = smudge;
  c.fillRect(x - 126, y - 126, 252, 252);
}

function traces(c: Brush, id: LocationId, day: number, indices: readonly number[], amount = 1) {
  const plate = locationPlate(id, day);
  const top = platePoint(plate, 0, 0).y;
  for (const index of indices) {
    const spot = LOCATIONS[id].spots[index];
    if (!spot) continue;
    // Darken the emptied part within its own traced boundary, and lay
    // nothing on it: flecks across a thing read as a fault of the picture.
    // Never mark an undiscovered spot. A pile shows the gap itself.
    c.save();
    c.globalAlpha *= amount;
    const traced = within(c, plate, spot.key);
    if (traced && !drawPile(c, id, spot.key, top)) darken(c, platePoint(plate, spot.x, spot.y));
    c.restore();
    if (!traced) continue;
    // The opening follows the shelf itself, including the side where a
    // cylindrical roll used to end, rather than the old object's outline.
    c.save();
    c.globalAlpha *= amount;
    emptyShelves(c, id, spot.key, top);
    c.restore();
    drawOpened(c, id, spot.key, day, top, amount);
    if (id === 'grocery' && spot.key === 'batteries') {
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
    drawPaper(c, id, spot.key, top, amount);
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
  traces(c, id, day, progress.searched.filter(i => i !== pulling));
  for (const index of scuffs) {
    if (progress.searched.includes(index)) continue;
    const spot = LOCATIONS[id].spots[index]!;
    // A disturbed patch remains for this visit, half as dark as an emptied one. The container
    // stays closed and the spot remains available for another attempt.
    c.save();
    c.globalAlpha = .5;
    if (within(c, plate, spot.key)) darken(c, platePoint(plate, spot.x, spot.y));
    c.restore();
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

export interface SearchMotion {
  readonly index: number;
  age: number;
}

export const SEARCH_SECONDS = .35;

export function drawSearch(c: Brush, id: LocationId, day: number, motion: SearchMotion) {
  const { age, index } = motion;
  traces(c, id, day, [index], smoothstep(0, SEARCH_SECONDS, age));
}
