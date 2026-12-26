import type { LocationId } from '../core/types';
import { seeded } from '../render/noise';

type Brush = CanvasRenderingContext2D;

let pigment: CanvasPattern | null = null;
function grain(c: Brush) {
  if (!pigment) {
    const tile = document.createElement('canvas');
    tile.width = tile.height = 96;
    const ink = tile.getContext('2d')!;
    const r = seeded(174);
    for (let i = 0; i < 3400; i++) {
      ink.fillStyle = i % 2 ? '#fbd9a31d' : '#1a09082d';
      ink.fillRect(r() * 96, r() * 96, 1 + r() ** 5 * 4, .45 + r());
    }
    pigment = c.createPattern(tile, 'repeat');
  }
  c.fillStyle = pigment ?? 'transparent';
}

// Paint only the newly exposed wood and metal. The front rail, vertical
// supports and surrounding objects belong to the original illustration.
// Coordinates are on the full 1280 × 853 plates, before the stage crop.
function recess(c: Brush, x: number, y: number, w: number, h: number, slope: number, metal = false) {
  c.save();
  c.translate(x, y); c.transform(1, slope, 0, 1, 0, 0);
  c.beginPath(); c.rect(0, 0, w, h); c.clip();
  const g = c.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#21130f');
  g.addColorStop(.38, metal ? '#403a30' : '#53301c');
  g.addColorStop(.77, metal ? '#514539' : '#714124');
  g.addColorStop(.78, metal ? '#695840' : '#91633c');
  g.addColorStop(1, metal ? '#927a59' : '#c18a52');
  c.fillStyle = g; c.fillRect(0, 0, w, h);
  c.fillStyle = '#21120d85';
  c.beginPath(); c.moveTo(0, 0); c.lineTo(.18 * h, 0); c.lineTo(.18 * h, .77 * h); c.lineTo(0, h); c.fill();
  for (let k = metal ? 13 : 26; k < w; k += metal ? 13 : 26) {
    c.fillStyle = '#1f120f88'; c.fillRect(k, 0, 1, h * .78);
    c.fillStyle = '#efa56345'; c.fillRect(k + 1, 0, 1, h * .78);
  }
  c.strokeStyle = '#321c12'; c.lineWidth = 3; c.strokeRect(0, 0, w, h);
  c.fillStyle = '#edbb78'; c.fillRect(0, h - 2, w, 1.4);
  grain(c); c.fillRect(0, 0, w, h);
  c.restore();
}

function box(c: Brush, outline: string) {
  const rim = new Path2D(outline);
  c.save();
  c.strokeStyle = '#e3b26e'; c.lineWidth = 3; c.stroke(rim);
  c.fillStyle = '#382116'; c.fill(rim);
  c.clip(rim);
  c.save();
  c.translate(0, 10); c.fillStyle = '#65402a'; c.fill(rim);
  c.translate(0, 10); c.fillStyle = '#96633c'; c.fill(rim);
  c.restore();
  grain(c); c.fill(rim);
  c.restore();
}

export function emptyShelves(c: Brush, id: LocationId, key: string, top: number) {
  c.save();
  c.translate(0, top);
  switch (id + '/' + key) {
    case 'shed/mesh':
      recess(c, 963, 329, 228, 101, .19);
      recess(c, 1207, 372, 18, 104, -.5);
      break;
    case 'shed/planks':
      recess(c, 963, 441, 228, 76, .2);
      recess(c, 1207, 488, 18, 75, -.5);
      break;
    case 'hardware/shelves':
      recess(c, 92, 192, 257, 87, -.31);
      box(c, 'M87 310 L132 294 L153 304 L109 319Z');
      box(c, 'M147 283 L188 268 L210 279 L168 294Z');
      box(c, 'M202 260 L240 248 L264 259 L225 273Z');
      box(c, 'M255 242 L293 230 L317 241 L278 255Z');
      break;
    case 'hardware/springbin':
      box(c, 'M510 568 L582 537 L652 598 L586 625Z');
      box(c, 'M585 535 L655 505 L723 565 L656 594Z');
      box(c, 'M660 504 L711 482 L780 537 L726 563Z');
      box(c, 'M590 628 L655 600 L703 643 L639 669Z');
      box(c, 'M660 598 L726 570 L776 609 L707 640Z');
      box(c, 'M731 568 L785 540 L830 580 L779 607Z');
      break;
    case 'garage/shelves':
      recess(c, 1054, 140, 196, 64, .31, true);
      break;
    case 'garage/locker':
      for (let i = 0; i < 3; i++) recess(c, 581, 97 + i * 67, 33, 65, -.41, true);
      break;
    case 'grocery/crates':
      box(c, 'M227 618 L280 589 L356 613 L313 640Z');
      box(c, 'M197 688 L227 672 L296 696 L264 710Z');
      break;
    case 'grocery/fridge':
      recess(c, 594, 139, 62, 47, -.27, true);
      break;
    case 'post/cage':
      recess(c, 954, 154, 77, 120, .18, true);
      recess(c, 954, 282, 77, 105, .18, true);
      c.fillStyle = '#d5a257'; c.fillRect(1031, 276, 19, 13);
      c.fillStyle = '#312014'; c.fillRect(1034, 279, 13, 7);
      break;
    case 'police/radios':
      recess(c, 102, 380, 113, 48, -.35, true);
      break;
    case 'police/locker':
      for (let i = 0; i < 3; i++) recess(c, 684, 112 + i * 80, 65, 77, .12, true);
      break;
    case 'townhall/sideboard':
      recess(c, 787, 317, 77, 69, .18);
      break;
    case 'townhall/leaflets':
      box(c, 'M972 532 L1019 497 L1074 511 L1025 546Z');
      box(c, 'M916 580 L947 559 L1001 568 L971 593Z');
      break;
  }
  c.restore();
}
